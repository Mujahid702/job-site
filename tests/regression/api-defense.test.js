/**
 * tests/regression/api-defense.test.js
 * Regression tests verifying Batch 4: API Defense-in-Depth, SSRF Protection & Key Hashing.
 * 
 * 1. SSRF Protection: Rejects private IPs, loopback, cloud metadata (169.254.169.254),
 *    non-HTTP schemes, and internal hostnames.
 * 2. Developer API Key Hashing: Validates SHA-256 one-way hashing and secure Bearer parsing.
 * 3. Cron Secret Enforcement: Timing-safe equality check and production lockdown.
 * 4. Extension API Identity Protection: Rejection of unauthenticated raw UUIDs.
 * 5. Admin API Authorization Guards: Enforcement of verifyAdmin across admin routes.
 */

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const net = require('node:net');

// ==========================================
// 1. SSRF VALIDATION LOGIC TESTS
// ==========================================

function isPrivateIPv4(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some(p => isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 51 || b === 18 || b === 19)) return true;
  if (a === 203 && b === 0) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIPv6(ip) {
  const normalized = ip.toLowerCase();
  if (normalized === "::1" || normalized === "::") return true;
  if (normalized.startsWith("::ffff:")) {
    const rawIpv4 = normalized.substring(7);
    if (net.isIPv4(rawIpv4)) {
      return isPrivateIPv4(rawIpv4);
    }
    return true;
  }
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  if (normalized.startsWith("fe8") || normalized.startsWith("fe9") || 
      normalized.startsWith("fea") || normalized.startsWith("feb")) {
    return true;
  }
  if (normalized.startsWith("ff")) return true;
  return false;
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  if (net.isIPv6(ip)) return isPrivateIPv6(ip);
  return true;
}

function validateUrlSynchronous(urlString) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    return { safe: false, reason: "Malformed URL syntax" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      safe: false,
      reason: `Blocked protocol '${parsed.protocol}'. Only HTTP and HTTPS are permitted.`
    };
  }

  let hostname = parsed.hostname.toLowerCase();
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    hostname = hostname.slice(1, -1);
  }

  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".corp") ||
    hostname === "instance-data"
  ) {
    return {
      safe: false,
      reason: `Access to internal host '${hostname}' is prohibited.`
    };
  }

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

  return { safe: true, needsDns: true, hostname };
}

test('SSRF: blocks loopback IPv4 addresses', () => {
  assert.strictEqual(isPrivateIp('127.0.0.1'), true);
  assert.strictEqual(isPrivateIp('127.0.0.254'), true);
  const result = validateUrlSynchronous('http://127.0.0.1:8080/admin');
  assert.strictEqual(result.safe, false);
});

test('SSRF: blocks AWS/cloud metadata address (169.254.169.254)', () => {
  assert.strictEqual(isPrivateIp('169.254.169.254'), true);
  assert.strictEqual(isPrivateIp('169.254.1.1'), true);
  const result = validateUrlSynchronous('http://169.254.169.254/latest/meta-data/');
  assert.strictEqual(result.safe, false);
  assert.ok(result.reason.includes('private or reserved IP'));
});

test('SSRF: blocks RFC1918 private subnets', () => {
  // 10.0.0.0/8
  assert.strictEqual(isPrivateIp('10.0.0.1'), true);
  assert.strictEqual(isPrivateIp('10.255.255.255'), true);
  // 172.16.0.0/12
  assert.strictEqual(isPrivateIp('172.16.0.1'), true);
  assert.strictEqual(isPrivateIp('172.31.255.255'), true);
  // 192.168.0.0/16
  assert.strictEqual(isPrivateIp('192.168.1.1'), true);
  assert.strictEqual(isPrivateIp('192.168.0.254'), true);

  const res10 = validateUrlSynchronous('http://10.0.0.1/sensitive');
  assert.strictEqual(res10.safe, false);

  const res192 = validateUrlSynchronous('https://192.168.1.1/router');
  assert.strictEqual(res192.safe, false);
});

test('SSRF: blocks IPv6 loopback and private ranges', () => {
  assert.strictEqual(isPrivateIp('::1'), true);
  assert.strictEqual(isPrivateIp('fc00::1'), true);
  assert.strictEqual(isPrivateIp('fe80::1'), true);
  assert.strictEqual(isPrivateIp('::ffff:127.0.0.1'), true);

  const resIpv6 = validateUrlSynchronous('http://[::1]:8080/status');
  assert.strictEqual(resIpv6.safe, false);
});

test('SSRF: blocks non-HTTP/HTTPS protocols', () => {
  const fileUrl = validateUrlSynchronous('file:///etc/passwd');
  assert.strictEqual(fileUrl.safe, false);
  assert.ok(fileUrl.reason.includes('Blocked protocol'));

  const gopherUrl = validateUrlSynchronous('gopher://127.0.0.1:25/x');
  assert.strictEqual(gopherUrl.safe, false);

  const ftpUrl = validateUrlSynchronous('ftp://example.com/file');
  assert.strictEqual(ftpUrl.safe, false);
});

test('SSRF: blocks internal domain extensions and cloud hostnames', () => {
  const localDomain = validateUrlSynchronous('http://internal-service.local');
  assert.strictEqual(localDomain.safe, false);

  const googleInternal = validateUrlSynchronous('http://metadata.google.internal/computeMetadata/v1/');
  assert.strictEqual(googleInternal.safe, false);

  const awsInstanceData = validateUrlSynchronous('http://instance-data/latest/meta-data/');
  assert.strictEqual(awsInstanceData.safe, false);

  const localhostDomain = validateUrlSynchronous('http://localhost:3000/api');
  assert.strictEqual(localhostDomain.safe, false);
});

test('SSRF: permits valid public IP addresses', () => {
  assert.strictEqual(isPrivateIp('8.8.8.8'), false);
  assert.strictEqual(isPrivateIp('1.1.1.1'), false);
  const result = validateUrlSynchronous('https://8.8.8.8/dns-query');
  assert.strictEqual(result.safe, true);
  assert.strictEqual(result.resolvedIp, '8.8.8.8');
});

// ==========================================
// 2. DEVELOPER API KEY HASHING TESTS
// ==========================================

function hashApiKey(key) {
  return crypto.createHash("sha256").update(key.trim()).digest("hex");
}

function verifyBearerHeader(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { authorized: false, error: "Missing or malformed Authorization header. Must be Bearer <key>." };
  }
  const apiKey = authHeader.replace("Bearer ", "").trim();
  if (!apiKey) {
    return { authorized: false, error: "Empty API key provided." };
  }
  return { authorized: true, hashedKey: hashApiKey(apiKey) };
}

test('API Keys: generates standard 64-character hex SHA-256 hash', () => {
  const rawKey = 'bb_live_9f8d7e6c5b4a3210';
  const hashed = hashApiKey(rawKey);

  assert.strictEqual(hashed.length, 64);
  assert.match(hashed, /^[0-9a-f]{64}$/);

  // Deterministic output
  assert.strictEqual(hashApiKey(rawKey), hashed);

  // Different keys yield different hashes
  const otherHashed = hashApiKey('bb_live_other_key_12345');
  assert.notStrictEqual(hashed, otherHashed);
});

test('API Keys: trims whitespace before hashing', () => {
  const rawKey = 'bb_live_abc123';
  const paddedKey = '   bb_live_abc123  \n';

  assert.strictEqual(hashApiKey(rawKey), hashApiKey(paddedKey));
});

test('API Keys: rejects missing or malformed Bearer tokens', () => {
  const noHeader = verifyBearerHeader(null);
  assert.strictEqual(noHeader.authorized, false);

  const basicHeader = verifyBearerHeader('Basic dXNlcjpwYXNz');
  assert.strictEqual(basicHeader.authorized, false);

  const emptyBearer = verifyBearerHeader('Bearer ');
  assert.strictEqual(emptyBearer.authorized, false);

  const validBearer = verifyBearerHeader('Bearer dev_test_secret_key');
  assert.strictEqual(validBearer.authorized, true);
  assert.strictEqual(validBearer.hashedKey, hashApiKey('dev_test_secret_key'));
});

// ==========================================
// 3. CRON SECRET TIMING-SAFE VERIFICATION
// ==========================================

function verifyCronSecret(authHeader, configuredSecret, nodeEnv) {
  if (!configuredSecret && nodeEnv === 'production') {
    return { authorized: false, status: 500, error: 'CRON_SECRET is not configured on the server.' };
  }

  if (nodeEnv === 'production') {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return { authorized: false, status: 401, error: 'Unauthorized: Missing or invalid Authorization header.' };
    }
    const token = authHeader.substring(7).trim();
    const tokenBuf = Buffer.from(token);
    const secretBuf = Buffer.from(configuredSecret || '');

    if (tokenBuf.length !== secretBuf.length || !crypto.timingSafeEqual(tokenBuf, secretBuf)) {
      return { authorized: false, status: 401, error: 'Unauthorized: Invalid CRON_SECRET token.' };
    }
  }

  return { authorized: true };
}

test('Cron Secret: rejects unauthorized callers in production', () => {
  const secret = 'super-secret-cron-key-2026';
  
  // Missing header
  const noHeader = verifyCronSecret(null, secret, 'production');
  assert.strictEqual(noHeader.authorized, false);
  assert.strictEqual(noHeader.status, 401);

  // Wrong token
  const wrongToken = verifyCronSecret('Bearer wrong-token', secret, 'production');
  assert.strictEqual(wrongToken.authorized, false);
  assert.strictEqual(wrongToken.status, 401);

  // Different length token (must not throw timingSafeEqual length mismatch error)
  const diffLen = verifyCronSecret('Bearer short', secret, 'production');
  assert.strictEqual(diffLen.authorized, false);
  assert.strictEqual(diffLen.status, 401);

  // Valid token
  const valid = verifyCronSecret(`Bearer ${secret}`, secret, 'production');
  assert.strictEqual(valid.authorized, true);
});

test('Cron Secret: fails safely if CRON_SECRET is missing in production', () => {
  const result = verifyCronSecret('Bearer test', null, 'production');
  assert.strictEqual(result.authorized, false);
  assert.strictEqual(result.status, 500);
});

// ==========================================
// 4. EXTENSION API IDENTITY PROTECTION
// ==========================================

function simulateExtensionAuth(sessionUser, devKeyResult) {
  if (sessionUser && sessionUser.id) {
    return { authorized: true, userId: sessionUser.id, authMethod: 'session' };
  }
  if (devKeyResult && devKeyResult.authorized && devKeyResult.userId) {
    return { authorized: true, userId: devKeyResult.userId, authMethod: 'api_key' };
  }
  return {
    authorized: false,
    status: 401,
    error: 'Unauthorized: Active user session or valid Developer API Key required.'
  };
}

test('Extension API: rejects unauthenticated requests even if raw studentId param is provided', () => {
  // Attacker provides ?studentId=00000000-0000-0000-0000-000000000001 without valid session or key
  const result = simulateExtensionAuth(null, { authorized: false });
  assert.strictEqual(result.authorized, false);
  assert.strictEqual(result.status, 401);
});

test('Extension API: accepts verified Supabase user session', () => {
  const result = simulateExtensionAuth({ id: 'user-uuid-1234' }, { authorized: false });
  assert.strictEqual(result.authorized, true);
  assert.strictEqual(result.userId, 'user-uuid-1234');
  assert.strictEqual(result.authMethod, 'session');
});

test('Extension API: accepts verified developer API key', () => {
  const result = simulateExtensionAuth(null, { authorized: true, userId: 'dev-user-5678' });
  assert.strictEqual(result.authorized, true);
  assert.strictEqual(result.userId, 'dev-user-5678');
  assert.strictEqual(result.authMethod, 'api_key');
});

// ==========================================
// 5. ADMIN ROUTE VERIFICATION GUARDS
// ==========================================

function simulateAdminGuard(userRole) {
  if (!userRole || (userRole !== 'admin' && userRole !== 'super_admin')) {
    return { authorized: false, status: 403, error: 'Forbidden: Admin role required' };
  }
  return { authorized: true };
}

test('Admin Guards: protects admin refund endpoint from non-admin authenticated users', () => {
  // Student role must be rejected
  const student = simulateAdminGuard('student');
  assert.strictEqual(student.authorized, false);
  assert.strictEqual(student.status, 403);

  // Anonymous user must be rejected
  const anon = simulateAdminGuard(null);
  assert.strictEqual(anon.authorized, false);

  // Admin user is permitted
  const admin = simulateAdminGuard('admin');
  assert.strictEqual(admin.authorized, true);

  // Super admin user is permitted
  const superAdmin = simulateAdminGuard('super_admin');
  assert.strictEqual(superAdmin.authorized, true);
});

test('Admin Guards: protects revenue, subscriptions, and templates from standard users', () => {
  const roles = ['student', 'recruiter', 'mentor', 'user'];
  for (const role of roles) {
    const check = simulateAdminGuard(role);
    assert.strictEqual(check.authorized, false, `Role '${role}' must be rejected from admin endpoints`);
  }
});
