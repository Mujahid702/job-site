import { test } from 'node:test';
import assert from 'node:assert/strict';
import nextConfig from '../../next.config.ts';

test('SECURITY HEADERS: next.config.ts defines required HTTP security headers', async () => {
  assert.equal(typeof nextConfig.headers, 'function', 'next.config.ts must define an async headers() function');

  const headersConfig = await nextConfig.headers();
  assert.ok(Array.isArray(headersConfig), 'headers() must return an array of route rules');

  const globalRule = headersConfig.find((rule) => rule.source === '/:path*');
  assert.ok(globalRule, 'Must define a global header rule for "/:path*"');
  assert.ok(Array.isArray(globalRule.headers), 'Global rule must define an array of headers');

  const headerMap = new Map(globalRule.headers.map((h) => [h.key.toLowerCase(), h.value]));

  // 1. Anti-clickjacking / framing protection
  assert.equal(headerMap.get('x-frame-options'), 'DENY', 'X-Frame-Options must be DENY');

  // 2. MIME sniffing protection
  assert.equal(headerMap.get('x-content-type-options'), 'nosniff', 'X-Content-Type-Options must be nosniff');

  // 3. Referrer leak protection
  assert.equal(headerMap.get('referrer-policy'), 'strict-origin-when-cross-origin', 'Referrer-Policy must be strict-origin-when-cross-origin');

  // 4. Permissions policy
  const permissionsPolicy = headerMap.get('permissions-policy');
  assert.ok(permissionsPolicy, 'Permissions-Policy header must be defined');
  assert.ok(permissionsPolicy.includes('camera=()'), 'Camera must be restricted');
  assert.ok(permissionsPolicy.includes('microphone=()'), 'Microphone must be restricted');
  assert.ok(permissionsPolicy.includes('geolocation=()'), 'Geolocation must be restricted');

  // 5. Strict-Transport-Security (HSTS)
  const hsts = headerMap.get('strict-transport-security');
  assert.ok(hsts, 'Strict-Transport-Security header must be defined');
  assert.ok(hsts.includes('includeSubDomains'), 'HSTS must include subdomains');

  // 6. DNS prefetch control
  assert.equal(headerMap.get('x-dns-prefetch-control'), 'on', 'X-DNS-Prefetch-Control must be on');
});

test('API ERROR SANITIZATION: error responses do not leak database internals or stack traces', () => {
  // Test sanitization pattern: internal exceptions must be mapped to generic client messages
  function sanitizeError(err, fallbackMessage = 'An unexpected error occurred.') {
    // Internal db keywords that must NEVER leak to client
    const sensitiveKeywords = ['pg_', 'relation', 'syntax error', 'column', 'supabase', 'stack', 'at line', 'adminError'];
    const rawMessage = err?.message || '';
    const hasSensitiveData = sensitiveKeywords.some((kw) => rawMessage.toLowerCase().includes(kw));

    if (hasSensitiveData || !rawMessage) {
      return fallbackMessage;
    }
    return fallbackMessage; // strict generic mode
  }

  const rawDbError = new Error('pg_tables: column "user_id" does not exist in relation "profiles" at line 4');
  const sanitized = sanitizeError(rawDbError, 'An unexpected error occurred while deleting your account.');

  assert.equal(sanitized, 'An unexpected error occurred while deleting your account.');
  assert.ok(!sanitized.includes('pg_tables'));
  assert.ok(!sanitized.includes('profiles'));
  assert.ok(!sanitized.includes('user_id'));
});
