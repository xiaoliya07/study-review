import assert from 'node:assert/strict';
import test from 'node:test';
import { addQuestions, initial, removeUnusedSamples } from '../src/data.js';

const sample = {
  stem: '若 f(x) 在点 x₀ 处可导，则 f(x) 在 x₀ 处一定？',
  choices: [
    { key: 'A', text: '连续' },
    { key: 'B', text: '有界' },
    { key: 'C', text: '单调' },
    { key: 'D', text: '有极值' },
  ],
  answer: 'A',
  explanation: '可导必连续，但连续不一定可导。',
};

test('removes an unused legacy sample and keeps imported questions in its course', () => {
  const state = structuredClone(initial);
  addQuestions(state, '高等数学', [sample, { ...sample, stem: '导入的题目' }]);
  assert.equal(removeUnusedSamples(state), true);
  assert.deepEqual(state.questions.map(question => question.stem), ['导入的题目']);
  assert.equal(state.courses.length, 1);
  assert.equal(removeUnusedSamples(state), false);
});

test('preserves samples with progress and removes a pristine sample course', () => {
  const state = structuredClone(initial);
  addQuestions(state, '高等数学', [sample]);
  state.session = { items: [{ id: state.questions[0].id }] };
  assert.equal(removeUnusedSamples(state), false);
  state.session = null;
  state.questions[0].note = '我的笔记';
  assert.equal(removeUnusedSamples(state), false);
  state.questions[0].note = '';
  assert.equal(removeUnusedSamples(state), true);
  assert.equal(state.questions.length, 0);
  assert.equal(state.courses.length, 0);
});
