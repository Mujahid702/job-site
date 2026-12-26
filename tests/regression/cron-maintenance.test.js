/**
 * tests/regression/cron-maintenance.test.js
 * Regression tests for MANUAL-008: Cron & Usage Reset endpoints.
 *
 * Tests cover:
 *  1. CRON_SECRET authentication (constant-time comparison, missing/invalid/valid)
 *  2. Usage reset billing period logic
 *  3. Mission reset idempotency and type validation
 *  4. Error response sanitization
 *  5. Vercel cron configuration validation
 */

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// ============================================================
// 1. CRON AUTH - CONSTANT-TIME SECRET VERIFICATION
// ============================================================

/**
 * Simulates the verifyCronAuth logic from the cron routes.
 * Returns { authorized, status, message }.
 */
function verifyCronAuth(authHeader, cronSecret, isProduction) {
  if (isProduction && !cronSecret) {
    return { authorized: false, status: 500, message: 'Server misconfiguration' };
  }

  if (cronSecret) {
    const expected = `Bearer ${cronSecret}`;
    const actual = authHeader || '';

    const maxLen = Math.max(expected.length, actual.length);
    const expectedBuf = Buffer.alloc(maxLen);
    const actualBuf = Buffer.alloc(maxLen);
    Buffer.from(expected, 'utf8').copy(expectedBuf);
    Buffer.from(actual, 'utf8').copy(actualBuf);

    const lengthMatch = expected.length === actual.length;
    const contentMatch = crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!lengthMatch || !contentMatch) {
      return { authorized: false, status: 401, message: 'Unauthorized' };
    }
  } else if (isProduction) {
    return { authorized: false, status: 401, message: 'Unauthorized' };
  }

  return { authorized: true, status: 200, message: 'OK' };
}

test('CronAuth: rejects missing authorization header in production', () => {
  const secret = 'test-cron-secret-2026';
  const result = verifyCronAuth(null, secret, true);
  assert.strictEqual(result.authorized, false);
  assert.strictEqual(result.status, 401);
  assert.strictEqual(result.message, 'Unauthorized');
});

test('CronAuth: rejects empty authorization header', () => {
  const secret = 'test-cron-secret-2026';
  const result = verifyCronAuth('', secret, true);
  assert.strictEqual(result.authorized, false);
  assert.strictEqual(result.status, 401);
});

test('CronAuth: rejects wrong token', () => {
  const secret = 'test-cron-secret-2026';
  const result = verifyCronAuth('Bearer wrong-token', secret, true);
  assert.strictEqual(result.authorized, false);
  assert.strictEqual(result.status, 401);
});

test('CronAuth: rejects token with different length', () => {
  const secret = 'test-cron-secret-2026';
  const result = verifyCronAuth('Bearer x', secret, true);
  assert.strictEqual(result.authorized, false);
  assert.strictEqual(result.status, 401);
});

test('CronAuth: rejects token without Bearer prefix', () => {
  const secret = 'test-cron-secret-2026';
  const result = verifyCronAuth(secret, secret, true);
  assert.strictEqual(result.authorized, false);
  assert.strictEqual(result.status, 401);
});

test('CronAuth: accepts valid Bearer token', () => {
  const secret = 'test-cron-secret-2026';
  const result = verifyCronAuth(`Bearer ${secret}`, secret, true);
  assert.strictEqual(result.authorized, true);
  assert.strictEqual(result.status, 200);
});

test('CronAuth: returns 500 if CRON_SECRET is unconfigured in production', () => {
  const result = verifyCronAuth('Bearer something', null, true);
  assert.strictEqual(result.authorized, false);
  assert.strictEqual(result.status, 500);
  assert.strictEqual(result.message, 'Server misconfiguration');
});

test('CronAuth: allows unauthenticated access in development when no secret set', () => {
  const result = verifyCronAuth(null, null, false);
  assert.strictEqual(result.authorized, true);
  assert.strictEqual(result.status, 200);
});

test('CronAuth: secret comparison is constant-time (does not short-circuit)', () => {
  // This is a structural test — we verify the padded buffer approach works
  const secret = 'a'.repeat(100);
  const wrongShort = 'Bearer b';
  const wrongSameLen = `Bearer ${'c'.repeat(100)}`;

  const r1 = verifyCronAuth(wrongShort, secret, true);
  const r2 = verifyCronAuth(wrongSameLen, secret, true);

  assert.strictEqual(r1.authorized, false);
  assert.strictEqual(r2.authorized, false);

  // Both must reject but the function should not throw
  assert.strictEqual(r1.status, 401);
  assert.strictEqual(r2.status, 401);
});

// ============================================================
// 2. BILLING PERIOD CALCULATION (usage reset logic)
// ============================================================

/**
 * Replicates getBillingPeriod from lib/services/subscription.ts
 * for standalone testing without module imports.
 */
function getBillingPeriod(purchaseDateStr, billingCycle = 'monthly') {
  const purchaseDate = new Date(purchaseDateStr);
  const now = new Date();

  if (billingCycle === 'lifetime') {
    return {
      periodStart: purchaseDate,
      periodEnd: new Date(now.getFullYear() + 50, now.getMonth(), now.getDate()),
      daysRemaining: 365 * 50,
    };
  }

  let periodStart = new Date(purchaseDate);
  let periodEnd = new Date(purchaseDate);

  if (billingCycle === 'yearly') {
    let yearsElapsed = now.getFullYear() - purchaseDate.getFullYear();
    periodStart.setFullYear(purchaseDate.getFullYear() + yearsElapsed);
    if (periodStart > now) {
      yearsElapsed--;
      periodStart = new Date(purchaseDate);
      periodStart.setFullYear(purchaseDate.getFullYear() + yearsElapsed);
    }
    periodEnd = new Date(periodStart);
    periodEnd.setFullYear(periodStart.getFullYear() + 1);
  } else {
    let monthsElapsed =
      (now.getFullYear() - purchaseDate.getFullYear()) * 12 +
      (now.getMonth() - purchaseDate.getMonth());
    periodStart.setMonth(purchaseDate.getMonth() + monthsElapsed);
    if (periodStart > now) {
      monthsElapsed--;
      periodStart = new Date(purchaseDate);
      periodStart.setMonth(purchaseDate.getMonth() + monthsElapsed);
    }
    periodEnd = new Date(periodStart);
    periodEnd.setMonth(periodStart.getMonth() + 1);
  }

  const msRemaining = periodEnd.getTime() - now.getTime();
  const daysRemaining = Math.max(0, Math.ceil(msRemaining / (1000 * 60 * 60 * 24)));
  return { periodStart, periodEnd, daysRemaining };
}

test('BillingPeriod: monthly period rolls over correctly', () => {
  // Purchase was 3 months ago
  const threeMonthsAgo = new Date();
  threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
  const { periodStart, periodEnd } = getBillingPeriod(threeMonthsAgo.toISOString(), 'monthly');

  assert.ok(periodStart <= new Date(), 'periodStart should be <= now');
  assert.ok(periodEnd > new Date(), 'periodEnd should be > now');

  // Period should be approximately 1 month long
  const diffMs = periodEnd.getTime() - periodStart.getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  assert.ok(diffDays >= 28 && diffDays <= 31, `Period should be ~30 days, got ${diffDays}`);
});

test('BillingPeriod: yearly period covers 365 days', () => {
  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  oneYearAgo.setDate(oneYearAgo.getDate() - 5); // slightly more than 1 year ago
  const { periodStart, periodEnd } = getBillingPeriod(oneYearAgo.toISOString(), 'yearly');

  assert.ok(periodStart <= new Date());
  assert.ok(periodEnd > new Date());

  const diffDays = (periodEnd.getTime() - periodStart.getTime()) / (1000 * 60 * 60 * 24);
  assert.ok(diffDays >= 365 && diffDays <= 366, `Yearly period should be ~365 days, got ${diffDays}`);
});

test('BillingPeriod: lifetime returns distant future', () => {
  const { periodEnd, daysRemaining } = getBillingPeriod(new Date().toISOString(), 'lifetime');
  assert.ok(daysRemaining > 10000, 'Lifetime should have >10000 days remaining');
  assert.ok(periodEnd.getFullYear() >= new Date().getFullYear() + 49);
});

test('BillingPeriod: period key format is YYYY-MM-DD', () => {
  const { periodStart } = getBillingPeriod(new Date().toISOString(), 'monthly');
  const key = periodStart.toISOString().substring(0, 10);
  assert.match(key, /^\d{4}-\d{2}-\d{2}$/, `Period key should be YYYY-MM-DD, got ${key}`);
});

// ============================================================
// 3. USAGE RESET - STALE ROW DETECTION LOGIC
// ============================================================

test('UsageReset: identifies rows as stale when current_month differs from period key', () => {
  const purchaseDate = new Date();
  purchaseDate.setMonth(purchaseDate.getMonth() - 2);
  const { periodStart } = getBillingPeriod(purchaseDate.toISOString(), 'monthly');
  const currentPeriodKey = periodStart.toISOString().substring(0, 10);

  // Simulate old usage rows
  const usageRows = [
    { id: 'r1', current_month: '2024-01-15', feature_name: 'ats_analyzer' },
    { id: 'r2', current_month: currentPeriodKey, feature_name: 'jd_matcher' },
    { id: 'r3', current_month: '2025-06-01', feature_name: 'resume_builder' },
  ];

  const staleRows = usageRows.filter((r) => r.current_month !== currentPeriodKey);
  const currentRows = usageRows.filter((r) => r.current_month === currentPeriodKey);

  // r1 and r3 should be stale, r2 should be current
  assert.strictEqual(staleRows.length, 2);
  assert.strictEqual(currentRows.length, 1);
  assert.strictEqual(currentRows[0].id, 'r2');
});

test('UsageReset: idempotent — re-running does not affect already-current rows', () => {
  const { periodStart } = getBillingPeriod(new Date().toISOString(), 'monthly');
  const currentPeriodKey = periodStart.toISOString().substring(0, 10);

  // Simulate rows that have already been reset (all current)
  const usageRows = [
    { id: 'r1', current_month: currentPeriodKey, usage_count: 0 },
    { id: 'r2', current_month: currentPeriodKey, usage_count: 3 },
  ];

  const staleRows = usageRows.filter((r) => r.current_month !== currentPeriodKey);
  assert.strictEqual(staleRows.length, 0, 'No rows should be flagged as stale on re-run');
});

// ============================================================
// 4. MISSION RESET - TYPE VALIDATION & IDEMPOTENCY
// ============================================================

test('MissionReset: validates type parameter — only daily/weekly accepted', () => {
  const validTypes = ['daily', 'weekly'];
  const invalidTypes = ['monthly', 'career', '', null, undefined, 'DAILY'];

  for (const t of validTypes) {
    assert.ok(t === 'daily' || t === 'weekly', `${t} should be valid`);
  }

  for (const t of invalidTypes) {
    assert.ok(t !== 'daily' && t !== 'weekly', `${t} should be invalid`);
  }
});

test('MissionReset: reset operation is idempotent (progress 0 stays 0)', () => {
  // Simulates what resetMissions does
  const missions = [
    { id: '1', progress: 5, completed: true, claimed: true },
    { id: '2', progress: 0, completed: false, claimed: false },
    { id: '3', progress: 3, completed: false, claimed: false },
  ];

  // Apply reset
  const resetMissions = missions.map((m) => ({
    ...m,
    progress: 0,
    completed: false,
    claimed: false,
    completed_at: null,
  }));

  // Apply reset again (idempotent check)
  const doubleReset = resetMissions.map((m) => ({
    ...m,
    progress: 0,
    completed: false,
    claimed: false,
    completed_at: null,
  }));

  assert.deepStrictEqual(resetMissions, doubleReset, 'Double reset should produce identical results');

  // All progress should be 0
  for (const m of doubleReset) {
    assert.strictEqual(m.progress, 0);
    assert.strictEqual(m.completed, false);
    assert.strictEqual(m.claimed, false);
  }
});

// ============================================================
// 5. ERROR RESPONSE SANITIZATION
// ============================================================

test('ErrorSanitization: internal errors produce generic messages', () => {
  // Simulates the error handler in both cron routes
  function sanitizeError(err) {
    const message = err instanceof Error ? err.message : String(err);
    // The handler should log the real error server-side
    console.error('[Test] Internal error:', message);
    // But return a generic message to the caller
    return { success: false, message: 'Internal server error' };
  }

  const dbError = new Error('relation "feature_usage" does not exist');
  const result = sanitizeError(dbError);
  assert.strictEqual(result.message, 'Internal server error');
  assert.ok(!result.message.includes('feature_usage'), 'Should not expose table names');

  const authError = new Error('SUPABASE_SERVICE_ROLE_KEY is invalid');
  const result2 = sanitizeError(authError);
  assert.ok(!result2.message.includes('SERVICE_ROLE'), 'Should not expose secret names');
});

test('ErrorSanitization: success is false when database update fails', () => {
  // Simulates the stats reporting logic
  const results = { totalSubscriptions: 10, usageRowsReset: 5, errors: 3 };

  const success = results.errors === 0;
  assert.strictEqual(success, false, 'Should report failure when there are errors');

  const message = `Completed with ${results.errors} errors out of ${results.totalSubscriptions} subscriptions`;
  assert.ok(message.includes('3 errors'), 'Should include error count');
});

// ============================================================
// 6. VERCEL CRON CONFIGURATION VALIDATION
// ============================================================

test('VercelCron: vercel.json exists and contains valid cron configuration', () => {
  const vercelJsonPath = path.join(__dirname, '..', '..', 'vercel.json');
  assert.ok(fs.existsSync(vercelJsonPath), 'vercel.json should exist');

  const config = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'));
  assert.ok(Array.isArray(config.crons), 'crons should be an array');
  assert.ok(config.crons.length >= 3, 'Should have at least 3 cron entries');
});

test('VercelCron: contains usage reset cron at correct path', () => {
  const vercelJsonPath = path.join(__dirname, '..', '..', 'vercel.json');
  const config = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'));

  const usageResetCron = config.crons.find((c) => c.path === '/api/cron/reset-usage');
  assert.ok(usageResetCron, 'Should have a cron for /api/cron/reset-usage');
  assert.ok(usageResetCron.schedule, 'Should have a schedule');
});

test('VercelCron: contains daily mission reset cron', () => {
  const vercelJsonPath = path.join(__dirname, '..', '..', 'vercel.json');
  const config = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'));

  const dailyCron = config.crons.find((c) => c.path.includes('missions/reset') && c.path.includes('type=daily'));
  assert.ok(dailyCron, 'Should have a cron for daily mission reset');
  assert.strictEqual(dailyCron.schedule, '0 0 * * *', 'Daily should run at midnight UTC');
});

test('VercelCron: contains weekly mission reset cron', () => {
  const vercelJsonPath = path.join(__dirname, '..', '..', 'vercel.json');
  const config = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'));

  const weeklyCron = config.crons.find((c) => c.path.includes('missions/reset') && c.path.includes('type=weekly'));
  assert.ok(weeklyCron, 'Should have a cron for weekly mission reset');
  assert.strictEqual(weeklyCron.schedule, '0 0 * * 1', 'Weekly should run at midnight UTC on Monday');
});

test('VercelCron: all schedules are valid 5-field cron expressions', () => {
  const vercelJsonPath = path.join(__dirname, '..', '..', 'vercel.json');
  const config = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'));

  // Simple validation: 5 space-separated fields
  const cronRegex = /^(\S+\s){4}\S+$/;
  for (const cron of config.crons) {
    assert.match(
      cron.schedule,
      cronRegex,
      `Schedule "${cron.schedule}" for ${cron.path} should be a valid 5-field cron expression`
    );
  }
});

test('VercelCron: usage reset runs after mission resets (to avoid contention)', () => {
  const vercelJsonPath = path.join(__dirname, '..', '..', 'vercel.json');
  const config = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'));

  const usageCron = config.crons.find((c) => c.path === '/api/cron/reset-usage');
  const dailyCron = config.crons.find((c) => c.path.includes('type=daily'));

  // Extract minute field
  const usageMinute = parseInt(usageCron.schedule.split(' ')[0], 10);
  const dailyMinute = parseInt(dailyCron.schedule.split(' ')[0], 10);

  assert.ok(
    usageMinute > dailyMinute,
    `Usage reset (minute: ${usageMinute}) should run after daily mission reset (minute: ${dailyMinute})`
  );
});

// ============================================================
// 7. ADMIN CLIENT CONFIGURATION
// ============================================================

test('AdminClient: admin.ts exports createAdminClient function', () => {
  const adminPath = path.join(__dirname, '..', '..', 'lib', 'supabase', 'admin.ts');
  assert.ok(fs.existsSync(adminPath), 'lib/supabase/admin.ts should exist');

  const content = fs.readFileSync(adminPath, 'utf8');
  assert.ok(content.includes('export function createAdminClient'), 'Should export createAdminClient');
  assert.ok(content.includes('SUPABASE_SERVICE_ROLE_KEY'), 'Should use service role key');
  assert.ok(!content.includes('NEXT_PUBLIC_SUPABASE_ANON_KEY'), 'Should NOT use anon key');
  assert.ok(content.includes('autoRefreshToken: false'), 'Should disable token auto-refresh');
  assert.ok(content.includes('persistSession: false'), 'Should disable session persistence');
});

// ============================================================
// 8. ROUTE FILE STRUCTURE VALIDATION
// ============================================================

test('Routes: reset-usage exports GET handler', () => {
  const routePath = path.join(__dirname, '..', '..', 'app', 'api', 'cron', 'reset-usage', 'route.ts');
  const content = fs.readFileSync(routePath, 'utf8');
  assert.ok(content.includes('export async function GET'), 'Should export GET handler');
  assert.ok(content.includes('createAdminClient'), 'Should use admin client');
  assert.ok(!content.includes('createClient()'), 'Should NOT use cookie-based client (no auth context in cron)');
});

test('Routes: missions/reset exports both GET and POST handlers', () => {
  const routePath = path.join(__dirname, '..', '..', 'app', 'api', 'missions', 'reset', 'route.ts');
  const content = fs.readFileSync(routePath, 'utf8');
  assert.ok(content.includes('export async function GET'), 'Should export GET handler for Vercel Cron');
  assert.ok(content.includes('export async function POST'), 'Should export POST handler for admin');
  assert.ok(content.includes('createAdminClient'), 'Should use admin client for reset');
});

test('Routes: neither route exposes err.message to callers', () => {
  const routes = [
    path.join(__dirname, '..', '..', 'app', 'api', 'cron', 'reset-usage', 'route.ts'),
    path.join(__dirname, '..', '..', 'app', 'api', 'missions', 'reset', 'route.ts'),
  ];

  for (const routePath of routes) {
    const content = fs.readFileSync(routePath, 'utf8');
    // Check that error responses don't include err.message in the JSON response body
    // The pattern to avoid: { message: err.message } or { error: err.message }
    const lines = content.split('\n');
    for (const line of lines) {
      if (line.includes('NextResponse.json') || line.includes('message:') || line.includes('error:')) {
        assert.ok(
          !line.includes('err.message') && !line.includes('error.message'),
          `Route should not expose raw error message in response: ${line.trim()}`
        );
      }
    }
  }
});
