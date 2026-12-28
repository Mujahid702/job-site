import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getSafeRedirectPath } from '../../lib/security/redirect.ts';

const ORIGIN = 'https://buggedbrain.vercel.app';
const FALLBACK = '/auth/verified';

test('OAUTH REDIRECT: allows legitimate internal relative paths', () => {
  assert.equal(getSafeRedirectPath('/dashboard', ORIGIN, FALLBACK), '/dashboard');
  assert.equal(getSafeRedirectPath('/resume/analyzer', ORIGIN, FALLBACK), '/resume/analyzer');
  assert.equal(getSafeRedirectPath('/dashboard?tab=projects', ORIGIN, FALLBACK), '/dashboard?tab=projects');
  assert.equal(
    getSafeRedirectPath('/dashboard?tab=projects&view=grid#overview', ORIGIN, FALLBACK),
    '/dashboard?tab=projects&view=grid#overview'
  );
  assert.equal(
    getSafeRedirectPath('/dashboard?ref=https%3A%2F%2Fexample.com', ORIGIN, FALLBACK),
    '/dashboard?ref=https%3A%2F%2Fexample.com'
  );
  assert.equal(getSafeRedirectPath('/', ORIGIN, FALLBACK), '/');
});

test('OAUTH REDIRECT: rejects protocol-relative URLs', () => {
  assert.equal(getSafeRedirectPath('//evil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('///evil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('//evil.com/dashboard', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('//user@evil.com', ORIGIN, FALLBACK), FALLBACK);
});

test('OAUTH REDIRECT: rejects absolute external URLs and non-path schemes', () => {
  assert.equal(getSafeRedirectPath('https://evil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('http://evil.com/phish', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('javascript:alert(1)', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('data:text/html,<script>alert(1)</script>', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('evil.com/dashboard', ORIGIN, FALLBACK), FALLBACK);
});

test('OAUTH REDIRECT: rejects backslash-based and control-character bypass attempts', () => {
  assert.equal(getSafeRedirectPath('/\\evil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('\\\\evil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('\\/evil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('/dashboard\\evil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('/\t/evil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('/\r\n/evil.com', ORIGIN, FALLBACK), FALLBACK);
});

test('OAUTH REDIRECT: rejects encoded/double-encoded bypasses and malformed URL input', () => {
  assert.equal(getSafeRedirectPath('/%2f/evil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('/%2F%2Fevil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('/%5cevil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('/%252f%252fevil.com', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('/%E0%A4%A', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('/dashboard?tab=%ZZ', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('/dashboard', 'not-a-valid-origin', FALLBACK), FALLBACK);
});

test('OAUTH REDIRECT: uses safe fallback for empty or missing redirect values', () => {
  assert.equal(getSafeRedirectPath('', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath('   ', ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath(null, ORIGIN, FALLBACK), FALLBACK);
  assert.equal(getSafeRedirectPath(undefined, ORIGIN, FALLBACK), FALLBACK);
});

test('OAUTH CALLBACK ROUTE: delegates next validation to getSafeRedirectPath', () => {
  const routePath = path.join(process.cwd(), 'app', 'auth', 'callback', 'route.ts');
  const source = fs.readFileSync(routePath, 'utf-8');

  assert.ok(source.includes('getSafeRedirectPath'), 'Callback route must use getSafeRedirectPath');
  assert.ok(source.includes("'/auth/verified'"), 'Callback route must preserve /auth/verified fallback');
  assert.ok(source.includes('/auth/auth-code-error'), 'Callback route must preserve error fallback');
  assert.ok(source.includes('exchangeCodeForSession(code)'), 'Callback route must preserve OAuth code exchange');
  assert.ok(!source.includes("next.startsWith('/')"), 'Callback route must not use naive startsWith check');
});

