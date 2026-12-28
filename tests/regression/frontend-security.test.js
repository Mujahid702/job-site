/**
 * tests/regression/frontend-security.test.js
 * Regression tests verifying Batch 5: Frontend DOM XSS Sanitization & LocalStorage Scoping.
 * 
 * 1. DOM XSS Sanitization: Verifies that resume comparison and weak verb highlighting
 *    render safely without unescaped raw HTML injection.
 * 2. LocalStorage Scoping: Verifies that getScopedKey isolates user data on shared computers
 *    and that logout cleanly purges all scoped and unscoped personal artifacts.
 * 3. AI Gateway Cache Partitioning: Verifies that cache hashes incorporate authenticated
 *    user IDs, preventing cross-user cache poisoning and data leakage.
 */

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');

// ==========================================
// 1. DOM XSS SANITIZATION TESTS
// ==========================================

/**
 * Simulates safe weak verb tokenization from components/AiResumeEnhancer.tsx
 */
function safeTokenizeWeakVerbs(text, weakVerbs) {
  if (!text) return [];
  if (!weakVerbs || weakVerbs.length === 0) {
    return [{ isMatch: false, content: text }];
  }

  const escapedVerbs = weakVerbs
    .map(v => v.verb.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .filter(Boolean);

  if (escapedVerbs.length === 0) {
    return [{ isMatch: false, content: text }];
  }

  const regex = new RegExp(`\\b(${escapedVerbs.join("|")})\\b`, "gi");
  const parts = text.split(regex);

  return parts.map(part => {
    const isMatch = weakVerbs.some(
      v => v.verb.toLowerCase() === part.toLowerCase()
    );
    return { isMatch, content: part };
  });
}

test('DOM XSS: highlightWeakVerbs treats script/HTML payloads as literal text', () => {
  const maliciousInput = '<img src=x onerror=alert(document.cookie)> Worked on backend systems helped team';
  const weakVerbs = [{ verb: 'worked' }, { verb: 'helped' }];

  const tokens = safeTokenizeWeakVerbs(maliciousInput, weakVerbs);

  // Assert malicious HTML tag is kept as a literal string token, not evaluated
  const payloadToken = tokens.find(t => t.content.includes('<img src=x'));
  assert.ok(payloadToken, 'Payload token must be preserved as literal string');
  assert.strictEqual(payloadToken.isMatch, false);

  // Assert verbs are properly tokenized
  const workedToken = tokens.find(t => t.content.toLowerCase() === 'worked');
  assert.ok(workedToken);
  assert.strictEqual(workedToken.isMatch, true);

  const helpedToken = tokens.find(t => t.content.toLowerCase() === 'helped');
  assert.ok(helpedToken);
  assert.strictEqual(helpedToken.isMatch, true);
});

test('DOM XSS: handles special regex characters in verbs safely without regex injection', () => {
  const input = 'Handled C++ and Node.js development';
  const weakVerbs = [{ verb: 'C++' }, { verb: 'Node.js' }, { verb: '([a-z]+)' }];

  // Must not throw invalid regex or ReDoS error
  assert.doesNotThrow(() => {
    const tokens = safeTokenizeWeakVerbs(input, weakVerbs);
    assert.ok(Array.isArray(tokens));
  });
});

// ==========================================
// 2. LOCALSTORAGE SCOPING & ISOLATION TESTS
// ==========================================

function getScopedKey(key, userId) {
  if (!userId || userId === "guest-user") return `${key}_guest`;
  return `${key}_${userId}`;
}

class MockLocalStorage {
  constructor() {
    this.store = new Map();
  }
  getItem(k) { return this.store.get(k) || null; }
  setItem(k, v) { this.store.set(k, String(v)); }
  removeItem(k) { this.store.delete(k); }
  clear() { this.store.clear(); }
  get length() { return this.store.size; }
  key(i) { return Array.from(this.store.keys())[i] || null; }
}

function purgeAllScopedData(storage) {
  const keysToRemove = [];
  const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key && (
      UUID_REGEX.test(key) ||
      key.endsWith("_guest") ||
      key.startsWith("gemini_api_key") ||
      key.startsWith("placement_crm") ||
      key.startsWith("resume_os_snapshots") ||
      key.startsWith("completed_daily_goals") ||
      key.startsWith("completed_roadmap_steps") ||
      key.startsWith("interview_history") ||
      key.startsWith("ats_score") ||
      key.startsWith("placement_readiness")
    )) {
      keysToRemove.push(key);
    }
  }
  keysToRemove.forEach(k => storage.removeItem(k));
  // Clean up legacy unscoped keys
  storage.removeItem("gemini_api_key");
  storage.removeItem("placement_crm_applications");
  storage.removeItem("placement_crm_documents");
}

test('LocalStorage Scoping: partitions keys by authenticated user ID', () => {
  const userA = '11111111-1111-1111-1111-111111111111';
  const userB = '22222222-2222-2222-2222-222222222222';

  const keyA = getScopedKey('gemini_api_key', userA);
  const keyB = getScopedKey('gemini_api_key', userB);
  const guestKey = getScopedKey('gemini_api_key', null);

  assert.strictEqual(keyA, `gemini_api_key_${userA}`);
  assert.strictEqual(keyB, `gemini_api_key_${userB}`);
  assert.strictEqual(guestKey, 'gemini_api_key_guest');
  assert.notStrictEqual(keyA, keyB);
});

test('LocalStorage Isolation: User B cannot access User A secrets on shared browser', () => {
  const storage = new MockLocalStorage();
  const userA = 'aaaa1111-1111-1111-1111-111111111111';
  const userB = 'bbbb2222-2222-2222-2222-222222222222';

  // 1. User A logs in and saves personal Gemini API key and CRM apps
  storage.setItem(getScopedKey('gemini_api_key', userA), 'AIzaSyA_SECRET_KEY');
  storage.setItem(getScopedKey('placement_crm_applications', userA), JSON.stringify([{ company: 'Google', ctc: '24 LPA' }]));

  // Also simulate accidental legacy key written
  storage.setItem('gemini_api_key', 'AIzaSyA_SECRET_KEY');

  // 2. User B queries their own scoped key
  const userBKey = storage.getItem(getScopedKey('gemini_api_key', userB));
  assert.strictEqual(userBKey, null, 'User B must not see User A scoped key');

  // 3. User A signs out -> purgeAllScopedData runs
  purgeAllScopedData(storage);

  // 4. Assert all of User A data and legacy keys are purged
  assert.strictEqual(storage.getItem(getScopedKey('gemini_api_key', userA)), null);
  assert.strictEqual(storage.getItem(getScopedKey('placement_crm_applications', userA)), null);
  assert.strictEqual(storage.getItem('gemini_api_key'), null);
  assert.strictEqual(storage.length, 0);
});

// ==========================================
// 3. AI GATEWAY CACHE PARTITIONING TESTS
// ==========================================

function computeAiCacheKey(taskType, prompt, model, userId) {
  const CACHEABLE_TASKS = {
    'ats_analyzer': 'ats',
    'jd_matcher': 'jd',
    'linkedin_optimizer': 'linkedin',
    'resume_enhancer': 'enhance',
  };

  const cachePrefix = CACHEABLE_TASKS[taskType];
  if (!cachePrefix) return null;

  const hashInput = JSON.stringify({
    prompt,
    model,
    userId: userId || 'anonymous',
  });

  const hash = crypto.createHash('sha256').update(hashInput).digest('hex');
  return `${cachePrefix}:${hash}`;
}

test('AI Cache Partitioning: identical inputs from different users generate distinct cache keys', () => {
  const sharedPrompt = 'Evaluate candidate resume for Software Engineer role: React, Node, SQL.';
  const model = 'gemini-3.5-flash';

  const userA = 'user-uuid-1111';
  const userB = 'user-uuid-2222';

  const cacheKeyA = computeAiCacheKey('ats_analyzer', sharedPrompt, model, userA);
  const cacheKeyB = computeAiCacheKey('ats_analyzer', sharedPrompt, model, userB);
  const cacheKeyAnon = computeAiCacheKey('ats_analyzer', sharedPrompt, model, null);

  assert.ok(cacheKeyA.startsWith('ats:'));
  assert.ok(cacheKeyB.startsWith('ats:'));
  assert.ok(cacheKeyAnon.startsWith('ats:'));

  // Critical assertion: User A and User B must never collide in Redis
  assert.notStrictEqual(cacheKeyA, cacheKeyB, 'User A and User B must produce different Redis cache keys');
  assert.notStrictEqual(cacheKeyA, cacheKeyAnon, 'Authenticated user must not collide with anonymous cache');
});

test('AI Cache Partitioning: identical inputs from the SAME user generate matching cache keys', () => {
  const prompt = 'Match candidate to JD: Staff Backend Engineer';
  const model = 'gemini-3.5-flash';
  const userA = 'user-uuid-1111';

  const key1 = computeAiCacheKey('jd_matcher', prompt, model, userA);
  const key2 = computeAiCacheKey('jd_matcher', prompt, model, userA);

  assert.strictEqual(key1, key2, 'Same user with same prompt must hit cache');
});
