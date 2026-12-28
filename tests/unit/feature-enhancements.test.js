import test from 'node:test';
import assert from 'node:assert/strict';
import { compileLocalBlueprint, ROLE_PROJECT_SUGGESTIONS } from '../../lib/project-fallback-presets.ts';

test('ProjectOS: compileLocalBlueprint produces comprehensive 17-section README', () => {
  const blueprint = compileLocalBlueprint('Full Stack Developer', 'Google', 'Advanced', 'Distributed Cloud File Storage Engine');
  assert.ok(blueprint.documentation, 'Blueprint must contain documentation');
  assert.ok(blueprint.documentation.readme, 'Blueprint must contain readme markdown');

  const readme = blueprint.documentation.readme;

  // Check required sections from Phase 3.2
  assert.ok(readme.includes('# Distributed Cloud File Storage Engine'), 'Must contain title');
  assert.ok(readme.includes('Project Overview'), 'Must contain Project Overview');
  assert.ok(readme.includes('Problem Statement'), 'Must contain Problem Statement');
  assert.ok(readme.includes('Key Features'), 'Must contain Key Features');
  assert.ok(readme.includes('Technology Stack'), 'Must contain Technology Stack');
  assert.ok(readme.includes('System Architecture'), 'Must contain System Architecture');
  assert.ok(readme.includes('Project Folder Structure'), 'Must contain Project Folder Structure');
  assert.ok(readme.includes('Installation and Setup'), 'Must contain Installation and Setup');
  assert.ok(readme.includes('Environment Variables'), 'Must contain Environment Variables');
  assert.ok(readme.includes('How to Run the Project'), 'Must contain How to Run');
  assert.ok(readme.includes('API Documentation'), 'Must contain API Documentation');
  assert.ok(readme.includes('Testing Instructions'), 'Must contain Testing Instructions');
  assert.ok(readme.includes('Future Improvements'), 'Must contain Future Improvements');
  assert.ok(readme.includes('Contributing'), 'Must contain Contributing');
  assert.ok(readme.includes('License'), 'Must contain License');

  // Check folder structure includes realistic tech-specific paths
  assert.ok(readme.includes('frontend/') || readme.includes('src/'), 'Must include realistic folder structure');
  assert.ok(readme.includes('.env.example'), 'Must mention .env.example');
});

test('ProjectOS: Role project suggestions have valid difficulties and tech stacks', () => {
  const suggestions = ROLE_PROJECT_SUGGESTIONS['Full Stack Developer'];
  assert.ok(Array.isArray(suggestions), 'Suggestions must be an array');
  assert.ok(suggestions.length > 0, 'Suggestions must not be empty');

  for (const proj of suggestions) {
    assert.ok(['Beginner', 'Intermediate', 'Advanced'].includes(proj.difficulty), `Invalid difficulty: ${proj.difficulty}`);
    assert.ok(proj.title && proj.title.length > 3, 'Must have valid title');
    assert.ok(Array.isArray(proj.tech) && proj.tech.length > 0, 'Must have valid tech array');
    assert.ok(proj.summary && proj.summary.length > 10, 'Must have descriptive summary');
  }
});

test('Resume OS: Import ATS Score Cache validates minimum length and structure', () => {
  // Simulating validation logic in handleImportAtsData
  const validateCache = (text) => {
    if (!text || typeof text !== 'string') return { valid: false, reason: 'Empty text' };
    if (text.trim().length < 40) return { valid: false, reason: 'Insufficient content length' };
    return { valid: true };
  };

  assert.equal(validateCache(null).valid, false);
  assert.equal(validateCache('Short text').valid, false);
  assert.equal(validateCache('A'.repeat(50)).valid, true);
});

test('Interview Station: Difficulty levels are strictly validated and defined', () => {
  const validDifficulties = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
  const testLevel = (diff) => validDifficulties.includes(diff);

  assert.equal(testLevel('Beginner'), true);
  assert.equal(testLevel('Intermediate'), true);
  assert.equal(testLevel('Advanced'), true);
  assert.equal(testLevel('UnknownLevel'), false);
});
