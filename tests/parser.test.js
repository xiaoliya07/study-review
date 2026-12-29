import assert from 'node:assert/strict';
import test from 'node:test';
import { parseQuestions, validDraft } from '../src/parser.js';

test('answer prose never starts an answer key or becomes option text', () => {
  const questions = parseQuestions(`导论
1. 哪个概念正确？
A. 价值
B. 社会存在
正确答案：B. 社会存在
第一章 唯物论与唯物辩证法
1. 下列哪项表述正确？
Ａ．运动
Ｂ．静止
正确答案：Ａ．运动
2. 哪项适用？
a) 实践
b) 理论
答案：a、b
解析：两项皆可。`);

  assert.equal(questions.length, 3);
  assert.ok(questions.every(validDraft));
  assert.deepEqual(questions.map(question => question.answer), ['B', 'A', 'AB']);
  assert.deepEqual(questions.map(question => question.choices.at(-1).text), ['社会存在', '静止', '理论']);
  assert.equal(questions[2].explanation, '两项皆可。');
});

test('answer ranges and numbered answer keys still work', () => {
  const body = '（1）第一题？ （A）甲 （B）乙\r【2】第二题？ A、丙 B、丁';
  for (const key of ['1-2: BA', '参考答案汇总：1.B 2.A', '参考答案\n（1）B 【2】A']) {
    const questions = parseQuestions(body + '\r' + key);
    assert.ok(questions.every(validDraft));
    assert.deepEqual(questions.map(question => question.answer), ['B', 'A']);
  }
});

test('recognizes an exact option text and leaves unmatched answers for review', () => {
  const parse = answer => parseQuestions(`第1题 哪个适用？
A. 经验
B. 实践
答案：${answer}`)[0];

  assert.equal(parse('实践').answer, 'B');
  assert.equal(parse('无法匹配').answer, '无法匹配');
  assert.equal(validDraft(parse('无法匹配')), false);
});
