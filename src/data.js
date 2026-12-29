import { openDB } from 'idb';
import marxismBank from './marxism-bank.js';
import marxismMultiple from './marxism-multiple.js';
import revisedMarxismBank from './marxism-revised.js';
import { answerLetters, validDraft } from './parser.js';

export const initial = { courses: [], questions: [], completedSessions: [], settings: { theme: 'light', autoNext: true, autoRemove: true }, session: null };
let opening;
function database() {
  opening ??= openDB('study-review', 1, { upgrade(db) { db.createObjectStore('state'); } });
  return opening;
}
export async function load() {
  return (await (await database()).get('state', 'app')) ?? structuredClone(initial);
}
export async function update(change, expectedRevision) {
  const transaction = (await database()).transaction('state', 'readwrite', { durability: 'strict' });
  const state = (await transaction.store.get('app')) ?? structuredClone(initial);
  const revision = state.revision ?? 0;
  if (expectedRevision !== undefined && revision !== expectedRevision) {
    await transaction.done;
    return { conflict: true, state };
  }
  change(state);
  state.revision = revision + 1;
  await transaction.store.put(state, 'app');
  await transaction.done;
  return state;
}
const legacySamples = [
  { course: '马克思主义基本原理', stem: '实践是检验真理的唯一标准，这是因为实践具有？', choices: [{ key: 'A', text: '直接现实性' }, { key: 'B', text: '客观物质性' }, { key: 'C', text: '自觉能动性' }, { key: 'D', text: '社会历史性' }], answer: 'A', explanation: '实践能够把主观认识同客观结果联系起来，因此具有直接现实性。' },
  { course: '马克思主义基本原理', stem: '商品的本质属性是？', choices: [{ key: 'A', text: '使用价值' }, { key: 'B', text: '价值' }, { key: 'C', text: '交换价值' }, { key: 'D', text: '价格' }], answer: 'B', explanation: '价值体现商品生产者之间的社会经济关系，是商品的本质属性。' },
  { course: '高等数学', stem: '若 f(x) 在点 x₀ 处可导，则 f(x) 在 x₀ 处一定？', choices: [{ key: 'A', text: '连续' }, { key: 'B', text: '有界' }, { key: 'C', text: '单调' }, { key: 'D', text: '有极值' }], answer: 'A', explanation: '可导必连续，但连续不一定可导。' },
  { course: '计算机网络', stem: 'TCP 协议属于 OSI 参考模型的哪一层？', choices: [{ key: 'A', text: '物理层' }, { key: 'B', text: '网络层' }, { key: 'C', text: '传输层' }, { key: 'D', text: '应用层' }], answer: 'C', explanation: 'TCP 提供端到端的可靠传输服务，属于传输层协议。' },
];

export function removeUnusedSamples(state) {
  const courseNames = new Map(state.courses.map(course => [course.id, course.name]));
  const sessions = [...state.completedSessions, state.session].filter(Boolean);
  const referenced = new Set(sessions.flatMap(session => session.items.map(item => item.id)));
  const removable = state.questions.filter(question =>
    !referenced.has(question.id) && !question.attempts.length && !question.note &&
    !question.favorite && !question.inNotebook &&
    legacySamples.some(sample =>
      sample.course === courseNames.get(question.courseId) &&
      sample.stem === question.stem && sample.explanation === question.explanation &&
      question.answer.length === 1 && question.answer[0] === sample.answer &&
      sample.choices.length === question.choices.length &&
      sample.choices.every((choice, index) =>
        choice.key === question.choices[index].key && choice.text === question.choices[index].text)
    )
  );
  if (!removable.length) return false;
  const ids = new Set(removable.map(question => question.id));
  const affectedCourses = new Set(removable.map(question => question.courseId));
  state.questions = state.questions.filter(question => !ids.has(question.id));
  const remainingCourses = new Set(state.questions.map(question => question.courseId));
  state.courses = state.courses.filter(course => !affectedCourses.has(course.id) || remainingCourses.has(course.id));
  return true;
}

export function deleteCourse(state, courseId) {
  const removed = new Set(state.questions.filter(question => question.courseId === courseId).map(question => question.id));
  if (state.session?.items.some(item => removed.has(item.id))) {
    throw new Error('请先结束包含这门课程的当前练习。');
  }
  state.courses = state.courses.filter(course => course.id !== courseId);
  state.questions = state.questions.filter(question => !removed.has(question.id));
  state.completedSessions = state.completedSessions.flatMap(session => {
    const items = session.items.filter(item => !removed.has(item.id));
    if (!items.length) return [];
    if (items.length === session.items.length) return [session];
    const responses = Object.fromEntries(Object.entries(session.responses).filter(([id]) => !removed.has(id)));
    const index = Math.min(session.items.slice(0, session.index).filter(item => !removed.has(item.id)).length, items.length - 1);
    return [{ ...session, items, responses, index }];
  });
}

export function addQuestions(state, courseName, drafts) {
  let course = state.courses.find(item => item.name === courseName);
  if (!course) {
    course = { id: crypto.randomUUID(), name: courseName };
    state.courses.push(course);
  }
  for (const { number, stem, choices, answer, explanation } of drafts) {
    state.questions.push({
      id: crypto.randomUUID(), courseId: course.id, ...(number && { number }), stem: stem.trim(), choices,
      answer: answerLetters(answer), explanation, attempts: [], streak: 0,
      inNotebook: false, favorite: false, note: '',
    });
  }
}
const normalizeStem = stem => stem.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

function questionFingerprint(question) {
  const answers = new Set(answerLetters(Array.isArray(question.answer) ? question.answer.join('') : question.answer));
  const options = question.choices.map(({ key, text }) => [normalizeStem(text), answers.has(key)]);
  return JSON.stringify([normalizeStem(question.stem), options.sort()]);
}

export const activeQuestions = state => state.questions.filter(question => !question.archived);

export function installMarxismBank(state) {
  if (state.settings.marxismBankVersion === 2) return;

  const courseName = '马克思主义基本原理';
  const named = state.courses.find(course => course.name === courseName);
  const oldBank = new Set([...marxismBank, ...marxismMultiple].map(questionFingerprint));
  const questionsByCourse = new Map(state.courses.map(course => [course.id, []]));
  for (const question of state.questions) questionsByCourse.get(question.courseId)?.push(question);
  const imported = state.courses.find(course => {
    const fingerprints = new Set((questionsByCourse.get(course.id) || []).map(questionFingerprint));
    return marxismBank.every(question => fingerprints.has(questionFingerprint(question)));
  });
  const target = imported ?? named;
  const wasInstalled = state.settings.marxismBankInstalled;
  state.settings.marxismBankInstalled = true;
  state.settings.marxismMultipleInstalled = true;
  state.settings.marxismBankVersion = 2;
  if (!target && wasInstalled) return;

  if (!target) {
    addQuestions(state, courseName, revisedMarxismBank);
    return;
  }

  const existing = questionsByCourse.get(target.id) || [];
  const byFingerprint = new Map(existing.map(question => [questionFingerprint(question), question]));
  const sessions = [...state.completedSessions, state.session].filter(Boolean);
  const referenced = new Set(sessions.flatMap(session => session.items.map(item => item.id)));
  const kept = new Set();
  const ordered = [];

  for (const draft of revisedMarxismBank) {
    const match = byFingerprint.get(questionFingerprint(draft));
    if (match) {
      match.number = draft.number;
      kept.add(match.id);
      ordered.push(match);
    } else {
      addQuestions(state, target.name, [draft]);
      ordered.push(state.questions.pop());
    }
  }

  const removed = new Set();
  for (const question of existing) {
    if (kept.has(question.id) || !oldBank.has(questionFingerprint(question))) continue;
    if (referenced.has(question.id) || question.attempts.length || question.inNotebook || question.note || question.favorite) {
      question.archived = true;
    } else {
      removed.add(question.id);
    }
  }
  state.questions = [
    ...ordered,
    ...state.questions.filter(question => !kept.has(question.id) && !removed.has(question.id)),
  ];
}

export function clearPracticeRecords(state) {
  state.session = null;
  state.completedSessions = [];
  for (const question of state.questions) {
    question.attempts = [];
    question.streak = 0;
    question.inNotebook = false;
  }
  state.questions = state.questions.filter(question => !question.archived || question.favorite || question.note);
}

export const examDefaults = { single: 60, multiple: 40, duration: 40 };

export function examQuestionPool(questions) {
  const unique = new Map();
  for (const question of questions) {
    const stem = normalizeStem(question.stem);
    const existing = unique.get(stem);
    if (!existing || (existing.answer.length === 1 && question.answer.length > 1)) {
      unique.set(stem, question);
    }
  }
  return [...unique.values()];
}

export function examQuestionGroups(questions) {
  const pool = examQuestionPool(questions);
  return {
    single: pool.filter(question => question.answer.length === 1),
    multiple: pool.filter(question => question.answer.length > 1),
  };
}

export function canStartExam({ single, multiple }) {
  return single.length >= examDefaults.single && multiple.length >= examDefaults.multiple;
}

export function selectExamQuestions(questions) {
  const groups = examQuestionGroups(questions);
  if (!canStartExam(groups)) return [];
  return [
    ...shuffle(groups.single).slice(0, examDefaults.single),
    ...shuffle(groups.multiple).slice(0, examDefaults.multiple),
  ];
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
      typeof q.favorite === 'boolean' && (q.archived === undefined || typeof q.archived === 'boolean') && Array.isArray(q.attempts) &&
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
