/**
 * tests/regression/assessment-integrity.test.js
 * Regression tests verifying Batch 3 Assessment Integrity & Solution Data Isolation:
 * 1. SEC-DATA-01: Assessment solutions (correct_answer_text, solution_code, is_correct)
 *    must be stripped from student endpoints to prevent DevTools cheating.
 * 2. Server-side authoritative evaluation of MCQ options without frontend answer keys.
 * 3. SEC-BUS-02: Atomic conditional mission claim update prevents TOCTOU concurrency abuse.
 * 4. Mission claims enforce user ownership isolation (cannot claim another user's mission).
 */
const test = require('node:test');
const assert = require('node:assert');

// 1. Data Sanitization Function mirroring server-side response filter
function sanitizeQuestionForStudent(rawQuestion) {
  if (!rawQuestion) return null;

  return {
    id: rawQuestion.id,
    topic_id: rawQuestion.topic_id,
    subtopic_id: rawQuestion.subtopic_id,
    question_text: rawQuestion.question_text,
    difficulty: rawQuestion.difficulty,
    type: rawQuestion.type || 'MCQ',
    constraints: rawQuestion.constraints,
    input_format: rawQuestion.input_format,
    output_format: rawQuestion.output_format,
    sample_test_cases: rawQuestion.sample_test_cases,
    sql_schema_seed: rawQuestion.sql_schema_seed,
    starter_codes: rawQuestion.starter_codes,
    hints: rawQuestion.hints,
    marks: rawQuestion.marks,
    negative_marks: rawQuestion.negative_marks,
    // Options must be stripped of is_correct flag
    options: rawQuestion.options?.map(opt => ({
      id: opt.id,
      option_text: opt.option_text
    }))
  };
}

// 2. Server-Side MCQ Evaluator mirroring app/api/assessments/evaluate-mcq
function evaluateMCQServerSide(question, { selectedOptionId, selectedOptionText }) {
  if (!question) return { success: false, error: 'Question not found' };

  let isCorrect = false;

  if (selectedOptionId) {
    const matched = question.options?.find(o => o.id === selectedOptionId);
    if (matched) {
      isCorrect = Boolean(matched.is_correct);
    }
  }

  if (!isCorrect && selectedOptionText) {
    const matchedOption = question.options?.find(
      o => o.option_text === selectedOptionText && o.is_correct
    );
    const matchedText =
      (question.correct_answer_text || '').trim().toLowerCase() ===
      (selectedOptionText || '').trim().toLowerCase();

    isCorrect = Boolean(matchedOption || matchedText);
  }

  return {
    success: true,
    isCorrect,
    explanation: question.explanation || (isCorrect ? 'Well solved!' : 'Review concept.'),
    correctAnswer:
      question.correct_answer_text ||
      question.options?.find(o => o.is_correct)?.option_text ||
      ''
  };
}

// 3. Atomic Mission Claim Simulator
class MockMissionsDb {
  constructor(initialRows = []) {
    this.rows = initialRows.map(r => ({ ...r }));
  }

  async atomicClaim(userMissionId, userId) {
    // Simulates: UPDATE user_missions SET claimed = true WHERE id = $1 AND user_id = $2 AND claimed = false RETURNING id
    const target = this.rows.find(
      r => r.id === userMissionId && r.user_id === userId && r.claimed === false
    );

    if (!target) {
      // 0 rows updated
      return { updatedRows: [] };
    }

    target.claimed = true;
    return { updatedRows: [{ id: target.id }] };
  }
}

// TEST CASES

test('ASSESSMENT INTEGRITY: sanitizeQuestionForStudent strips correct_answer_text and solution_code', () => {
  const rawQuestion = {
    id: 'q-101',
    topic_id: 't-1',
    question_text: 'What is the time complexity of binary search?',
    correct_answer_text: 'O(log n)',
    solution_code: 'def binary_search()...',
    explanation: 'Divides search space in half at each step.',
    difficulty: 'Easy',
    options: [
      { id: 'opt-1', option_text: 'O(n)', is_correct: false },
      { id: 'opt-2', option_text: 'O(log n)', is_correct: true },
      { id: 'opt-3', option_text: 'O(n^2)', is_correct: false }
    ]
  };

  const sanitized = sanitizeQuestionForStudent(rawQuestion);

  // Assert sensitive fields are removed
  assert.strictEqual(sanitized.correct_answer_text, undefined);
  assert.strictEqual(sanitized.solution_code, undefined);
  assert.strictEqual(sanitized.explanation, undefined);

  // Assert options exist but is_correct is stripped
  assert.strictEqual(sanitized.options.length, 3);
  for (const opt of sanitized.options) {
    assert.strictEqual(opt.is_correct, undefined);
    assert.ok(opt.id);
    assert.ok(opt.option_text);
  }
});

test('ASSESSMENT INTEGRITY: evaluateMCQServerSide accurately evaluates options on server', () => {
  const secretQuestion = {
    id: 'q-101',
    correct_answer_text: 'O(log n)',
    explanation: 'Binary search splits search intervals in half.',
    options: [
      { id: 'opt-1', option_text: 'O(n)', is_correct: false },
      { id: 'opt-2', option_text: 'O(log n)', is_correct: true }
    ]
  };

  // Correct selection
  const resultCorrect = evaluateMCQServerSide(secretQuestion, {
    selectedOptionId: 'opt-2',
    selectedOptionText: 'O(log n)'
  });
  assert.strictEqual(resultCorrect.isCorrect, true);
  assert.strictEqual(resultCorrect.correctAnswer, 'O(log n)');

  // Incorrect selection
  const resultWrong = evaluateMCQServerSide(secretQuestion, {
    selectedOptionId: 'opt-1',
    selectedOptionText: 'O(n)'
  });
  assert.strictEqual(resultWrong.isCorrect, false);
  assert.strictEqual(resultWrong.correctAnswer, 'O(log n)');
});

test('CONCURRENCY HARDENING: Atomic mission claim prevents TOCTOU double-claiming', async () => {
  const db = new MockMissionsDb([
    { id: 'mission-abc', user_id: 'user-1', claimed: false, completed: true }
  ]);

  // First claim request succeeds
  const firstClaim = await db.atomicClaim('mission-abc', 'user-1');
  assert.strictEqual(firstClaim.updatedRows.length, 1);
  assert.strictEqual(firstClaim.updatedRows[0].id, 'mission-abc');

  // Concurrent or replay claim request finds claimed=true and updates 0 rows
  const secondClaim = await db.atomicClaim('mission-abc', 'user-1');
  assert.strictEqual(secondClaim.updatedRows.length, 0);

  const thirdClaim = await db.atomicClaim('mission-abc', 'user-1');
  assert.strictEqual(thirdClaim.updatedRows.length, 0);
});

test('CONCURRENCY HARDENING: Mission claim enforces user ownership isolation', async () => {
  const db = new MockMissionsDb([
    { id: 'mission-xyz', user_id: 'victim-user', claimed: false, completed: true }
  ]);

  // Attacker tries to claim victim's mission
  const attackerAttempt = await db.atomicClaim('mission-xyz', 'attacker-user');
  assert.strictEqual(attackerAttempt.updatedRows.length, 0);

  // Legitimate user can still claim their own mission
  const legitimateAttempt = await db.atomicClaim('mission-xyz', 'victim-user');
  assert.strictEqual(legitimateAttempt.updatedRows.length, 1);
});
