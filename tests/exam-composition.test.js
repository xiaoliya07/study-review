import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, installMarxismBank, selectExamQuestions } from '../src/data.js';

test('exam picks 60 distinct single-choice questions followed by 40 distinct multi-select questions', () => {
  const state = structuredClone(initial);
  installMarxismBank(state);
  const duplicated = state.questions.map(q => ({ ...q, id: 'copy-' + q.id }));
  const selected = selectExamQuestions([...state.questions, ...duplicated]);
  assert.equal(selected.length, 100);
  assert.equal(new Set(selected.map(q => q.stem)).size, 100);
  assert.ok(selected.slice(0, 60).every(q => q.answer.length === 1));
  assert.ok(selected.slice(60).every(q => q.answer.length > 1));
});

test('exam cannot start if either question type is short', () => {
  const state = structuredClone(initial);
  installMarxismBank(state);
  for (const isSingle of [true, false]) {
    const oneType = state.questions.filter(q => (q.answer.length === 1) === isSingle);
    assert.deepEqual(selectExamQuestions(oneType), []);
  }
});
