import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPrompts, sample } from '../public/study.js';

test('a named formula keeps its answer out of the prompt', () => {
  const [prompt] = buildPrompts('# Mechanics\n- **Kinetic energy:** KE = ½mv²');
  assert.equal(prompt.topic, 'Mechanics');
  assert.equal(prompt.title, 'Write the formula for “Kinetic energy”.');
  assert.equal(prompt.answer, 'KE = ½mv²');
  assert.ok(!prompt.detail.includes(prompt.answer));
});

test('mixed course material produces definition, topic and formula practice', () => {
  const prompts = buildPrompts('Momentum: Mass times velocity\nImpulse and collisions\nImpulse: J = Δp');
  assert.deepEqual(prompts.map((prompt) => prompt.topic), ['Definition', 'Topic recall', 'Formula recall']);
  assert.deepEqual(prompts.map((prompt) => prompt.answer), ['Mass times velocity', '', 'J = Δp']);
});

test('syllabus headings can produce a recall prompt without inventing an answer', () => {
  const [prompt] = buildPrompts('# Thermodynamics');
  assert.match(prompt.title, /Thermodynamics/);
  assert.equal(prompt.answer, '');
});

test('duplicate lines and page numbers do not produce extra prompts', () => {
  assert.equal(buildPrompts('Page 1\n2\nMomentum: Mass times velocity\fMomentum: Mass times velocity').length, 1);
  assert.equal(sample.prompts.length, 6);
});
