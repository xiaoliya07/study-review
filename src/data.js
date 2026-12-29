import { openDB } from 'idb';
import { answerLetters, validDraft } from './parser.js';

export const initial = { courses: [], questions: [], completedSessions: [], settings: { theme: 'light', autoNext: false, autoRemove: true }, session: null };
let opening;
function database() {
  opening ??= openDB('study-review', 1, { upgrade(db) { db.createObjectStore('state'); } });
  return opening;
}
export async function load() {
  return (await (await database()).get('state', 'app')) ?? structuredClone(initial);
}
export async function update(change) {
  const transaction = (await database()).transaction('state', 'readwrite');
  const state = (await transaction.store.get('app')) ?? structuredClone(initial);
  change(state);
  await transaction.store.put(state, 'app');
  await transaction.done;
  return state;
}
export function addQuestions(state, courseName, drafts) {
  let course = state.courses.find(item => item.name === courseName);
  if (!course) {
    course = { id: crypto.randomUUID(), name: courseName };
    state.courses.push(course);
  }
  for (const { stem, choices, answer, explanation } of drafts) {
    state.questions.push({
      id: crypto.randomUUID(), courseId: course.id, stem: stem.trim(), choices,
      answer: answerLetters(answer), explanation, attempts: [], streak: 0,
      inNotebook: false, favorite: false, note: '',
    });
  }
}
export function sameAnswer(left, right) {
  return left.length === right.length && right.every(letter => left.includes(letter));
}
export function recordAttempt(question, selected, settings) {
  const correct = sameAnswer(selected, question.answer);
  question.attempts.push({ selected, correct, at: Date.now() });
  question.streak = correct ? question.streak + 1 : 0;
  if (!correct) question.inNotebook = true;
  if (settings.autoRemove && question.streak >= 2) question.inNotebook = false;
  return correct;
}
export function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export const wrongCount = question => question.attempts.filter(attempt => !attempt.correct).length;
export function stats(questions) {
  const attempts = questions.flatMap(question => question.attempts);
  return {
    done: questions.filter(question => question.attempts.length).length,
    wrong: questions.filter(question => question.inNotebook).length,
    rate: attempts.length ? Math.round(attempts.filter(attempt => attempt.correct).length * 100 / attempts.length) : null,
  };
}
export function backupData(raw) {
  const data = raw?.data;
  const isText = value => typeof value === 'string';
  const stringArray = value => Array.isArray(value) && value.every(isText);
  if (raw?.format !== 'study-review' || raw.version !== 1 || !Array.isArray(data?.courses) ||
    !Array.isArray(data.questions) || !Array.isArray(data.completedSessions) ||
    !['light', 'dark'].includes(data.settings?.theme) ||
    !['autoNext', 'autoRemove'].every(key => typeof data.settings[key] === 'boolean')) throw new Error('无法识别此备份文件。');
  const courseIds = new Set(data.courses.map(course => course?.id));
  const questionIds = new Set(data.questions.map(question => question?.id));
  if (courseIds.size !== data.courses.length || questionIds.size !== data.questions.length ||
    !data.courses.every(course => isText(course?.id) && isText(course.name) && course.name.trim()) ||
    !data.questions.every(q => q && isText(q.id) && courseIds.has(q.courseId) &&
      isText(q.stem) && isText(q.explanation) && isText(q.note) && stringArray(q.answer) &&
      Array.isArray(q.choices) && q.choices.every(c => c && /^[A-H]$/.test(c.key) && isText(c.text)) &&
      validDraft({ ...q, answer: q.answer.join('') }) &&
      Number.isInteger(q.streak) && q.streak >= 0 && typeof q.inNotebook === 'boolean' &&
      typeof q.favorite === 'boolean' && Array.isArray(q.attempts) &&
      q.attempts.every(a => a && stringArray(a.selected) && typeof a.correct === 'boolean' && Number.isFinite(a.at)))) {
    throw new Error('备份中的课程或题目数据不完整。');
  }
  const bank = new Map(data.questions.map(question => [question.id, question]));
  const validSession = session => {
    if (!session || !isText(session.id) || !isText(session.label) ||
      !['ordered', 'random', 'memory', 'exam'].includes(session.mode) ||
      !Array.isArray(session.items) || !session.items.length ||
      !Number.isInteger(session.index) || session.index < 0 || session.index >= session.items.length ||
      !session.responses || typeof session.responses !== 'object' ||
      (session.mode === 'exam' && !Number.isFinite(session.deadline))) return false;
    const items = new Set(session.items.map(item => item?.id));
    return items.size === session.items.length && session.items.every(item => {
      const question = bank.get(item?.id);
      return question && stringArray(item.order) && new Set(item.order).size === question.choices.length &&
        item.order.length === question.choices.length && item.order.every(key => question.choices.some(choice => choice.key === key));
    }) && Object.entries(session.responses).every(([id, response]) =>
      items.has(id) && stringArray(response) && response.every(key => bank.get(id).choices.some(choice => choice.key === key)));
  };
  if ((data.session !== null && !validSession(data.session)) ||
    !data.completedSessions.every(session => validSession(session) && Number.isFinite(session.finishedAt))) {
    throw new Error('备份中的练习记录不完整。');
  }
  return data;
}
export function download(filename, contents, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([contents], { type: type + ';charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
