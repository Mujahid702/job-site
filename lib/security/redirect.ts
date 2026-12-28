const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;

/**
 * Splits a relative URL string into its path portion and trailing query/fragment.
 */
function splitPathAndSuffix(value: string): { path: string; suffix: string } {
  const queryIdx = value.indexOf('?');
  const hashIdx = value.indexOf('#');

  let splitIdx = -1;
  if (queryIdx !== -1 && hashIdx !== -1) {
    splitIdx = Math.min(queryIdx, hashIdx);
  } else if (queryIdx !== -1) {
    splitIdx = queryIdx;
  } else if (hashIdx !== -1) {
    splitIdx = hashIdx;
  }

  if (splitIdx === -1) {
    return { path: value, suffix: '' };
  }
  return { path: value.slice(0, splitIdx), suffix: value.slice(splitIdx) };
}

/**
 * Validates and normalizes an internal redirect path against the expected origin.
 * Rejects protocol-relative URLs, external URLs, backslashes, control characters,
 * and malformed or encoded bypass attempts.
 */
export function getSafeRedirectPath(
  rawNext: string | null | undefined,
  baseOrigin: string,
  fallback = '/auth/verified'
): string {
  if (typeof rawNext !== 'string') {
    return fallback;
  }

  // Reject control characters (including tabs, CR/LF, null bytes) and backslashes anywhere in the input.
  if (CONTROL_CHARS_RE.test(rawNext) || rawNext.includes('\\')) {
    return fallback;
  }

  const trimmed = rawNext.trim();
  if (!trimmed) {
    return fallback;
  }

  // Must start with a single leading slash (rejects absolute URLs, schemes, and protocol-relative "//...").
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return fallback;
  }

  const { path: rawPath, suffix: rawSuffix } = splitPathAndSuffix(trimmed);

  // Iteratively decode the path portion to block encoded / double-encoded bypasses (e.g. /%2f/evil.com, /%5cevil.com).
  let decodedPath = rawPath;
  for (let i = 0; i < 3; i++) {
    let nextDecoded: string;
    try {
      nextDecoded = decodeURIComponent(decodedPath);
    } catch {
      return fallback;
    }

    if (
      CONTROL_CHARS_RE.test(nextDecoded) ||
      nextDecoded.includes('\\') ||
      nextDecoded.startsWith('//')
    ) {
      return fallback;
    }

    if (nextDecoded === decodedPath) {
      break;
    }
    decodedPath = nextDecoded;
  }

  // Validate percent-encoding in query/fragment without blocking legitimate encoded query parameter values.
  if (rawSuffix) {
    try {
      decodeURIComponent(rawSuffix);
    } catch {
      return fallback;
    }
  }

  // Final canonical parse & strict same-origin verification.
  let parsedBase: URL;
  let resolved: URL;
  try {
    parsedBase = new URL(baseOrigin);
    resolved = new URL(trimmed, parsedBase);
  } catch {
    return fallback;
  }

  if (
    resolved.origin !== parsedBase.origin ||
    resolved.protocol !== parsedBase.protocol ||
    !resolved.pathname.startsWith('/') ||
    resolved.pathname.startsWith('//')
  ) {
    return fallback;
  }

  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}

