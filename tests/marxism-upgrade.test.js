import assert from 'node:assert/strict';
import test from 'node:test';
import { activeQuestions, addQuestions, backupData, clearPracticeRecords, initial, installMarxismBank } from '../src/data.js';
import oldBank from '../src/marxism-bank.js';
import oldMultiple from '../src/marxism-multiple.js';

const courseName = '马克思主义基本原理';

test('installs 297 active questions, including 64 multi-select questions, once', () => {
  const state = structuredClone(initial);
  installMarxismBank(state);
  installMarxismBank(state);
  assert.equal(state.questions.length, 297);
  assert.equal(state.questions.filter(question => question.answer.length > 1).length, 64);
  assert.deepEqual(state.questions.map(question => question.number), Array.from({ length: 297 }, (_, i) => i + 1));
});

test('upgrades the built-in bank and preserves existing practice and custom questions', () => {
  const state = structuredClone(initial);
  state.settings.marxismBankInstalled = state.settings.marxismMultipleInstalled = true;
  addQuestions(state, courseName, [...oldBank, ...oldMultiple, { ...oldBank[0], stem: '自己的题目' }]);
  const [same, , revised] = state.questions;
  same.attempts.push({ selected: same.answer, correct: true, at: 1 });
  same.streak = 1;
  revised.attempts.push({ selected: [], correct: false, at: 1 });
  revised.inNotebook = true;
  revised.note = '复习笔记';
  revised.favorite = true;
  state.session = {
    id: 'session', label: '顺序刷题', mode: 'ordered', index: 0,
    items: [same, revised].map(q => ({ id: q.id, order: q.choices.map(c => c.key) })),
    responses: { [same.id]: same.answer },
  };
  state.completedSessions.push({ ...state.session, finishedAt: 2 });

  installMarxismBank(state);
  assert.equal(activeQuestions(state).length, 298);
  assert.equal(activeQuestions(state).filter(question => question.answer.length > 1).length, 64);
  assert.equal(activeQuestions(state)[0].id, same.id);
  assert.equal(same.attempts.length, 1);
  assert.ok(revised.archived && revised.inNotebook);
  assert.deepEqual(state.session.items.map(item => item.id), [same.id, revised.id]);
  backupData({ format: 'study-review', version: 1, data: state });

  clearPracticeRecords(state);
  assert.equal(state.session, null);
  assert.deepEqual(state.completedSessions, []);
  assert.ok(state.questions.every(q => !q.attempts.length && !q.inNotebook && q.streak === 0));
  assert.equal(activeQuestions(state).length, 298);
  assert.equal(revised.note, '复习笔记');
  assert.ok(state.questions.includes(revised) && revised.favorite);
});

test('upgrade respects removal of the previously installed course', () => {
  const state = structuredClone(initial);
  state.settings.marxismBankInstalled = true;
  installMarxismBank(state);
  assert.deepEqual(state.courses, []);
});
