import dns from "dns";
import { promisify } from "util";
import net from "net";

const dnsLookup = promisify(dns.lookup);

export interface SsrfValidationResult {
  safe: boolean;
  reason?: string;
  resolvedIp?: string;
}

/**
 * Checks if an IPv4 address falls within private, loopback, link-local, or reserved ranges.
 */
function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some(p => isNaN(p) || p < 0 || p > 255)) {
    return true; // Malformed IPv4 is treated as unsafe
  }

  const [a, b] = parts;

  // 0.0.0.0/8 - Current network
  if (a === 0) return true;

  // 10.0.0.0/8 - Private RFC1918
  if (a === 10) return true;

  // 127.0.0.0/8 - Loopback
  if (a === 127) return true;

  // 100.64.0.0/10 - Shared address space (Carrier-grade NAT)
  if (a === 100 && b >= 64 && b <= 127) return true;

  // 169.254.0.0/16 - Link-local / Cloud Instance Metadata (e.g. AWS 169.254.169.254)
  if (a === 169 && b === 254) return true;

  // 172.16.0.0/12 - Private RFC1918 (172.16.0.0 - 172.31.255.255)
  if (a === 172 && b >= 16 && b <= 31) return true;

  // 192.168.0.0/16 - Private RFC1918
  if (a === 192 && b === 168) return true;

  // 192.0.0.0/24, 192.0.2.0/24 - Documentation & TEST-NET
  if (a === 192 && b === 0) return true;

  // 198.51.100.0/24, 203.0.113.0/24 - TEST-NET-2, TEST-NET-3
  if (a === 198 && (b === 51 || b === 18 || b === 19)) return true;
  if (a === 203 && b === 0) return true;

  // 224.0.0.0/4 - Multicast
  // 240.0.0.0/4 - Reserved (Future use)
  if (a >= 224) return true;

  return false;
}

/**
 * Checks if an IPv6 address falls within private, loopback, or reserved ranges.
 */
function isPrivateIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase();

  // ::1 loopback and :: unspecified
  if (normalized === "::1" || normalized === "::") return true;

  // IPv4-mapped IPv6 (::ffff:192.0.2.128 or ::ffff:7f00:1)
  if (normalized.startsWith("::ffff:")) {
    const rawIpv4 = normalized.substring(7);
    if (net.isIPv4(rawIpv4)) {
      return isPrivateIPv4(rawIpv4);
    }
    return true;
  }

  // fc00::/7 - Unique local addresses (ULA)
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;

  // fe80::/10 - Link-local unicast
  if (normalized.startsWith("fe8") || normalized.startsWith("fe9") || 
      normalized.startsWith("fea") || normalized.startsWith("feb")) {
    return true;
  }

  // ff00::/8 - Multicast
  if (normalized.startsWith("ff")) return true;

  return false;
}

/**
 * Checks whether an IP (v4 or v6) is private or reserved.
 */
export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    return isPrivateIPv4(ip);
  }
  if (net.isIPv6(ip)) {
    return isPrivateIPv6(ip);
  }
  return true;
}

/**
 * Comprehensive SSRF validation:
 * 1. Requires valid http: or https: scheme (rejects file:, gopher:, ftp:, etc.)
 * 2. Rejects local domain names (localhost, *.local, *.internal)
 * 3. Resolves DNS and checks the resulting IP against private/cloud metadata ranges.
 */
export async function validateSafeUrl(urlString: string): Promise<SsrfValidationResult> {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    return { safe: false, reason: "Malformed URL syntax" };
  }

  // Scheme validation: strictly http or https
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      safe: false,
      reason: `Blocked protocol '${parsed.protocol}'. Only HTTP and HTTPS are permitted.`
    };
  }

  let hostname = parsed.hostname.toLowerCase();
  // Strip IPv6 square brackets if present (e.g. "[::1]" -> "::1")
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    hostname = hostname.slice(1, -1);
  }

  // Block obvious localhost and internal hostnames
  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".corp") ||
    hostname === "instance-data" // AWS metadata hostname
  ) {
    return {
      safe: false,
      reason: `Access to internal host '${hostname}' is prohibited.`
    };
  }

  // Direct IP address in URL
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      return {
        safe: false,
        reason: `Access to private or reserved IP address '${hostname}' is prohibited.`,
        resolvedIp: hostname
      };
    }
    return { safe: true, resolvedIp: hostname };
  }

  // Resolve DNS to verify the target IP address
  try {
    const lookupResult = await dnsLookup(hostname, { all: true });
    if (!lookupResult || lookupResult.length === 0) {
      return { safe: false, reason: `Could not resolve hostname '${hostname}'.` };
    }

    for (const record of lookupResult) {
      if (isPrivateIp(record.address)) {
        return {
          safe: false,
          reason: `Resolved IP address '${record.address}' is within a private or reserved range.`,
          resolvedIp: record.address
        };
      }
    }

    return { safe: true, resolvedIp: lookupResult[0].address };
  } catch (dnsErr: any) {
    return {
      safe: false,
      reason: `DNS resolution failed for host '${hostname}': ${dnsErr.message}`
    };
  }
}
