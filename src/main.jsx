import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft, ArrowRight, BarChart3, BookOpen, Bookmark, Check, ChevronDown, Clock3, CloudDownload,
  Download, FileArchive, FileCheck2, FileText, Flame, FolderOpen, GraduationCap, Heart, HelpCircle,
  Keyboard, LayoutDashboard, ListChecks, Menu, Moon, MoreHorizontal, Pencil, Plus, RotateCcw, Search,
  Settings, ShieldCheck, Sparkles, Sun, Target, Timer, Trash2, Upload, X, Zap,
} from 'lucide-react';
import './styles.css';
import { activeQuestions, addQuestions, backupData, clearPracticeRecords, deleteCourse, download, examDefaults, examQuestionPool, installMarxismBank, load, recordAttempt, removeUnusedSamples, sameAnswer, selectExamQuestions, shuffle, stats, update, wrongCount } from './data.js';
import { parseQuestions, readQuestionFile, validDraft } from './parser.js';

function cn() { return Array.from(arguments).filter(Boolean).join(' '); }
function formatDate(timestamp) { return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(new Date(timestamp)); }
function courseName(state, id) { return state.courses.find(course => course.id === id)?.name || '未分类'; }
function questionStats(question) { const attempts = question.attempts.length; return { attempts, wrong: wrongCount(question), accuracy: attempts ? Math.round(question.attempts.filter(item => item.correct).length * 100 / attempts) : 0 }; }

function App() {
  const [state, setState] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const saving = useRef(false);
  const storageRequested = useRef(false);
  const [view, setView] = useState('overview');
  const [advanceRevision, setAdvanceRevision] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [examResult, setExamResult] = useState(null);
  const [modal, setModal] = useState(null);
  const [tutorialOpen, setTutorialOpen] = useState(null);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [setup, setSetup] = useState({ courseId: 'all', mode: 'random', ...examDefaults });
  const [drafts, setDrafts] = useState([]);
  const [importText, setImportText] = useState('');
  const [importCourse, setImportCourse] = useState('');
  const [importNotice, setImportNotice] = useState('');
  const [savingImport, setSavingImport] = useState(false);
  const [notebookFilter, setNotebookFilter] = useState('all');
  const [activeCourseId, setActiveCourseId] = useState(null);
  const [notebookCourse, setNotebookCourse] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortWrong, setSortWrong] = useState(true);
  const [toast, setToast] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    load().then(data => {
      if (!removeUnusedSamples(data) && data.settings.marxismBankVersion === 2) {
        setState(data);
        return;
      }
      update(current => {
        removeUnusedSamples(current);
        installMarxismBank(current);
      }).then(setState, () => setState(data));
    }).catch(() => setLoadFailed(true));
  }, []);
  useEffect(() => { if (state) document.documentElement.dataset.theme = state.settings.theme; }, [state?.settings.theme]);
  useEffect(() => {
    if (!menuOpen && !modal) return;
    const dismiss = event => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        if (!savingImport) setModal(null);
      }
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [menuOpen, modal, savingImport]);

  const persist = async next => {
    if (saving.current) {
      notify('正在保存，请稍后再试。');
      return null;
    }
    if (!storageRequested.current && navigator.storage?.persist) {
      storageRequested.current = true;
      navigator.storage.persist().catch(() => {});
    }
    const warnWhileSaving = event => {
      event.preventDefault();
      event.returnValue = '';
    };
    saving.current = true;
    window.addEventListener('beforeunload', warnWhileSaving);
    try {
      const saved = await update(current => Object.assign(current, next), state.revision ?? 0);
      if (saved.conflict === true) {
        setState(saved.state);
        notify('已载入另一标签页保存的进度，请重试本次操作。');
        return null;
      }
      setState(saved);
      return saved;
    } catch {
      notify('保存失败，请检查浏览器的本地存储权限后重试。');
      return null;
    } finally {
      saving.current = false;
      window.removeEventListener('beforeunload', warnWhileSaving);
    }
  };
  const notify = message => { setToast(message); window.setTimeout(() => setToast(''), 2400); };
  const navigate = page => {
    setAdvanceRevision(null);
    setMenuOpen(false);
    setView(page);
    window.scrollTo(0, 0);
  };
  const openCourse = courseId => {
    setActiveCourseId(courseId);
    navigate('course');
  };
  const openNotebook = (courseId = null) => {
    setNotebookCourse(courseId);
    setNotebookFilter('all');
    setSearchTerm('');
    navigate('notebook');
  };
  const navigateMain = page => page === 'notebook' ? openNotebook() : navigate(page);
  const openSetup = (courseId = 'all', mode) => {
    setSetup(current => ({ ...current, courseId, mode: mode || current.mode }));
    setMenuOpen(false);
    setModal('setup');
  };
  const openImport = (courseName = '') => {
    setMenuOpen(false);
    setModal('import');
    setDrafts([]);
    setImportText('');
    setImportCourse(typeof courseName === 'string' ? courseName : '');
    setImportNotice('');
  };
  const parseText = text => {
    setImportText(text);
    const parsed = parseQuestions(text);
    setDrafts(parsed.map(item => ({ ...item, choices: item.choices.map(choice => ({ ...choice })), answer: item.answer || '' })));
    setImportNotice(parsed.length ? '已识别 ' + parsed.length + ' 道题，请在保存前快速校对。' : '暂未识别到选择题。请选择包含题干、A/B 等选项和正确答案的题库文件，或检查粘贴内容。');
  };
  const startSession = async (settings = setup, source) => {
    const pool = source || activeQuestions(state).filter(question => settings.courseId === 'all' || question.courseId === settings.courseId);
    if (!pool.length) return notify('这个科目还没有题目。');
    const selected = settings.mode === 'exam' ? selectExamQuestions(examQuestionPool(pool), Number(settings.count)) : settings.mode === 'random' ? shuffle(pool) : pool;
    const items = selected.map(question => ({ id: question.id, order: settings.mode === 'random' ? shuffle(question.choices).map(choice => choice.key) : question.choices.map(choice => choice.key) }));
    const session = { id: crypto.randomUUID(), courseId: settings.courseId === 'all' ? null : settings.courseId, label: settings.mode === 'exam' ? '模拟自测' : settings.mode === 'memory' ? '考前速记' : settings.mode === 'random' ? '随机乱序' : '顺序刷题', mode: settings.mode, ...(settings.quickMode && { quickMode: settings.quickMode }), items, index: 0, responses: {}, startedAt: Date.now(), deadline: settings.mode === 'exam' ? Date.now() + Number(settings.duration) * 60000 : null };
    if (!await persist({ ...state, session })) return;
    setModal(null);
    navigate('practice');
  };
  const startQuickPractice = quickMode => {
    const mode = quickMode === 'exam' ? 'exam' : 'random';
    const wrongQuestions = quickMode === 'wrong' ? state.questions.filter(question => question.inNotebook) : null;
    const wrongCourses = new Set(wrongQuestions?.map(question => question.courseId));
    if (wrongCourses.size > 1) return openNotebook();
    if (wrongQuestions && !wrongQuestions.length) return notify('当前没有待重刷的错题。');
    if (!wrongQuestions && !activeQuestions(state).length) return notify('请先导入题目。');

    const courseId = wrongQuestions?.[0].courseId || 'all';
    const currentSession = state.session;
    if (currentSession?.quickMode === quickMode && currentSession.courseId === (courseId === 'all' ? null : courseId)) {
      return navigate('practice');
    }
    if (currentSession && !window.confirm('当前还有一场未完成的练习。要放弃这场练习并开始新练习吗？')) return;
    startSession({ courseId, mode, ...examDefaults, quickMode }, wrongQuestions);
  };
  const openHomePractice = () => {
    if (state.session) navigate('practice');
    else startQuickPractice('random');
  };
  const finishSession = async () => {
    if (!state?.session) return;
    const next = structuredClone(state);
    const { session } = next;
    const finished = { ...session, finishedAt: Date.now() };
    let result;
    if (session.mode === 'exam') {
      const bank = new Map(next.questions.map(question => [question.id, question]));
      const missed = [];
      for (const { id } of session.items) {
        const question = bank.get(id);
        const response = session.responses[id] || [];
        if (!recordAttempt(question, response, next.settings)) missed.push({ question, response });
      }
      result = { total: session.items.length, missed, courseId: session.courseId };
    }
    next.completedSessions.push(finished);
    next.session = null;
    if (!await persist(next)) return;
    if (result) setExamResult(result);
    setModal(null);
    if (session.mode === 'exam') navigate('result');
    else if (session.courseId) openCourse(session.courseId);
    else navigate('overview');
    notify('练习已完成。');
  };
  useEffect(() => {
    if (state?.session?.mode !== 'exam') return;
    const tick = () => {
      if (Date.now() >= state.session.deadline) finishSession();
      else setState(current => ({ ...current }));
    };
    if (Date.now() >= state.session.deadline) {
      finishSession();
      return;
    }
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [state]);

  const currentQuestion = state?.session ? state.questions.find(question => question.id === state.session.items[state.session.index]?.id) : null;
  const currentOrder = state?.session && currentQuestion ? state.session.items[state.session.index].order : [];
  const selected = state?.session && currentQuestion ? state.session.responses[currentQuestion.id] || [] : [];
  const [pending, setPending] = useState([]);
  useEffect(() => setPending([]), [currentQuestion?.id, state?.session?.id]);
  useEffect(() => {
    if (view !== 'practice' || advanceRevision === null || state.revision !== advanceRevision) return;
    const timer = window.setTimeout(() => {
      setAdvanceRevision(null);
      if (state.session.mode === 'exam' && state.session.deadline <= Date.now()) return;
      moveQuestion(1);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [advanceRevision, state?.revision, view]);
  const answerCurrent = async key => {
    if (!currentQuestion || state.session.mode === 'memory') return;
    const existing = state.session.responses[currentQuestion.id];
    const exam = state.session.mode === 'exam';
    if (existing !== undefined && !exam) return;
    const multiple = currentQuestion.answer.length > 1;
    if (multiple && key) {
      const toggle = values => values.includes(key) ? values.filter(item => item !== key) : [...values, key];
      if (!exam) {
        setPending(toggle);
        return;
      }
      const next = structuredClone(state);
      next.session.responses[currentQuestion.id] = toggle(existing || []);
      persist(next);
      return;
    }
    const response = key ? [key] : exam ? existing : pending;
    if (!response?.length) return;
    const next = structuredClone(state);
    const question = next.questions.find(item => item.id === currentQuestion.id);
    next.session.responses[question.id] = response;
    const shouldAdvance = exam || recordAttempt(question, response, next.settings);
    const hasNext = next.session.index < next.session.items.length - 1;
    const saved = await persist(next);
    if (shouldAdvance && next.settings.autoNext && hasNext && saved) setAdvanceRevision(saved.revision);
  };
  const savePracticeNote = note => {
    const next = structuredClone(state);
    next.questions.find(question => question.id === currentQuestion.id).note = note;
    persist(next);
  };
  const moveQuestion = delta => {
    if (!state?.session) return;
    const next = structuredClone(state);
    next.session.index = Math.max(0, Math.min(next.session.items.length - 1, next.session.index + delta));
    persist(next);
  };
  const saveImport = async () => {
    if (savingImport) return;
    const course = importCourse.trim() || '未分类题库';
    const valid = drafts.filter(validDraft);
    if (!valid.length) return setImportNotice('至少保留一道完整题目，答案需要匹配选项。');
    setSavingImport(true);
    try {
      const saved = await update(current => {
        addQuestions(current, course, valid);
      });
      setState(saved);
      setModal(null);
      setView('overview');
      notify('已保存 ' + valid.length + ' 道题到「' + course + '」。');
    } catch {
      setImportNotice('保存失败，请检查浏览器是否允许本地数据存储，然后重试。');
    } finally {
      setSavingImport(false);
    }
  };
  const removeCourse = async course => {
    if (!window.confirm(`删除「${course.name}」及其题目和练习记录？删除后无法直接撤销。`)) return;
    try {
      setState(await update(current => deleteCourse(current, course.id)));
      notify('课程已删除。');
    } catch (error) {
      notify(error.message || '删除失败，请重试。');
    }
  };
  const updateDraft = (index, key, value) => setDrafts(items => items.map((item, i) => i === index ? { ...item, [key]: value } : item));
  const updateChoice = (index, choiceIndex, value) => setDrafts(items => items.map((item, i) => i === index ? { ...item, choices: item.choices.map((choice, j) => j === choiceIndex ? { ...choice, text: value } : choice) } : item));
  const totals = state ? { ...stats(activeQuestions(state)), wrong: state.questions.filter(question => question.inNotebook).length } : { done: 0, wrong: 0, rate: null };
  if (loadFailed) return <div className="loading-screen">暂时无法读取本地题库，请检查浏览器存储权限后重新载入。</div>;
  if (!state) return <div className="loading-screen">正在载入本地题库…</div>;

  const showTutorial = tutorialOpen ?? !state.settings.tutorialSeen;
  const tutorialSidebarOpen = showTutorial && Boolean(tutorialSteps[tutorialStep].target);
  const closeTutorial = () => {
    setTutorialOpen(false);
    if (!state.settings.tutorialSeen) {
      persist({ ...state, settings: { ...state.settings, tutorialSeen: true } });
    }
  };

  const activeCourse = state.courses.find(course => course.id === activeCourseId);
  const wrongCourse = state.courses.find(course => course.id === notebookCourse);
  const sessionCourse = state.courses.find(course => course.id === state.session?.courseId);
  const isOverview = view === 'overview' || (view === 'course' && !activeCourse);
  const homePracticeLabel = state.session ? '继续做题' : '开始做题';
  let content;
  if (isOverview) {
    content = <Overview state={state} totals={totals} onNavigate={navigateMain} onImport={openImport} onQuickStart={startQuickPractice} onPractice={openHomePractice} practiceLabel={homePracticeLabel} onCourse={openCourse} onCourseNotebook={openNotebook} onDeleteCourse={removeCourse} />;
  } else if (view === 'course') {
    content = <CourseHome course={activeCourse} questions={activeQuestions(state).filter(question => question.courseId === activeCourse.id)}
      onBack={() => navigate('overview')} onStart={() => openSetup(activeCourse.id)}
      onNotebook={() => openNotebook(activeCourse.id)} onImport={() => openImport(activeCourse.name)} />;
  } else if (view === 'practice') {
    content = <Practice state={state} currentQuestion={currentQuestion} currentOrder={currentOrder} selected={state.session?.mode === 'exam' || state.session?.responses[currentQuestion?.id] ? selected : pending} onAnswer={answerCurrent}
      onBack={() => sessionCourse ? openCourse(sessionCourse.id) : navigate('overview')} backLabel={sessionCourse ? '返回课程' : '返回总览'}
      onPrev={() => moveQuestion(-1)} onNext={() => moveQuestion(1)} onFinish={finishSession} onSetup={() => openSetup()} onPersist={persist} onSaveNote={savePracticeNote} shortcuts={!modal && !menuOpen} />;
  } else if (view === 'notebook') {
    content = wrongCourse ? <Notebook key={wrongCourse.id} state={state} course={wrongCourse} onBack={() => openNotebook()}
      filter={notebookFilter} setFilter={setNotebookFilter} searchTerm={searchTerm} setSearchTerm={setSearchTerm} sortWrong={sortWrong} setSortWrong={setSortWrong}
      onStart={questions => startSession({ ...setup, courseId: wrongCourse.id, mode: 'random' }, questions)} onPersist={persist} notify={notify} />
      : <NotebookCourses state={state} onCourse={openNotebook} />;
  }
  else if (view === 'import') content = <ImportLanding onOpen={openImport} />;
  else if (view === 'support') content = <SupportPage />;
  else if (view === 'history') content = <History state={state} />;
  else if (view === 'result' && examResult) content = <ExamResult result={examResult} onNotebook={() => openNotebook(examResult.courseId)} />;
  else content = <SettingsView state={state} onPersist={persist} notify={notify} />;

  return <div className={cn('app-shell', state.settings.theme === 'dark' && 'dark-mode')}>
    {menuOpen && <button className="menu-overlay" aria-label="关闭菜单" onClick={() => setMenuOpen(false)} />}
    <Sidebar state={state} view={view} courseId={activeCourseId} onNavigate={navigateMain} onImport={openImport} onCourse={openCourse} open={menuOpen || tutorialSidebarOpen} onClose={() => setMenuOpen(false)} onTutorial={() => { setMenuOpen(false); setTutorialStep(0); setTutorialOpen(true); }} />
    <main className="main-area">
      <Topbar state={state} totals={totals} onTheme={() => persist({ ...state, settings: { ...state.settings, theme: state.settings.theme === 'light' ? 'dark' : 'light' } })} onImport={openImport} practiceLabel={isOverview ? homePracticeLabel : '开始刷题'} onPractice={isOverview ? openHomePractice : () => openSetup((view === 'course' && activeCourse?.id) || (view === 'notebook' && wrongCourse?.id) || 'all')} menuOpen={menuOpen} onMenu={() => setMenuOpen(open => !open)} />
      <div className="page-content">{content}</div>
    </main>
    {modal === 'setup' && <PracticeSetup state={state} value={setup} setValue={setSetup} onClose={() => setModal(null)} onStart={() => startSession()} />}
    {modal === 'import' && <ImportModal drafts={drafts} text={importText} course={importCourse} notice={importNotice} setCourse={setImportCourse} saving={savingImport} setText={parseText} updateDraft={updateDraft} updateChoice={updateChoice} removeDraft={index => setDrafts(items => items.filter((_, i) => i !== index))} onClose={() => setModal(null)} onSave={saveImport} onFile={async file => { try {
      parseText(await readQuestionFile(file));
      setImportCourse(current => current.trim() || file.name.replace(/\.[^.]+$/, ''));
    } catch (error) {
      setImportNotice(error.message);
    } }} fileRef={fileRef} />}
    {showTutorial && <Tutorial step={tutorialStep} onStep={setTutorialStep} onClose={closeTutorial} />}
    <PrintNotebook state={state} />
    {toast && <div className="toast"><Check size={16} />{toast}</div>}
  </div>;
}

function Sidebar({ state, view, courseId, onNavigate, onImport, onCourse, open, onClose, onTutorial }) {
  const nav = [['overview', '总览', LayoutDashboard], ['practice', '开始刷题', ListChecks], ['notebook', '错题本', Bookmark], ['import', '题库导入', Upload]];
  const wrong = state.questions.filter(question => question.inNotebook).length;
  return <aside id="main-menu" className={cn('sidebar', open && 'menu-open')} aria-label="主菜单">
    <button className="menu-close icon-button" aria-label="关闭菜单" onClick={onClose}><X size={20} /></button>
    <div className="brand"><div className="brand-mark"><BookOpen size={19} /></div><div><strong>题醒</strong><span>期末复习工作台</span></div></div>
    <div className="sidebar-section"><p className="sidebar-label">工作台</p>{nav.map(([key, label, ItemIcon]) => <button key={key} data-tutorial-target={key} className={cn('side-nav', view === key && 'active')} aria-current={view === key ? 'page' : undefined} onClick={() => onNavigate(key)}><ItemIcon size={18} />{label}{key === 'notebook' && wrong > 0 && <span className="nav-count">{wrong}</span>}</button>)}</div>
    <div className="sidebar-section"><p className="sidebar-label">我的课程</p>{state.courses.map((course, index) => <button key={course.id} data-tutorial-target={index === 0 ? 'course' : undefined} className={cn('course-link', view === 'course' && courseId === course.id && 'active')} aria-current={view === 'course' && courseId === course.id ? 'page' : undefined} onClick={() => onCourse(course.id)}><span className="course-dot" />{course.name}</button>)}<button data-tutorial-target={state.courses.length ? undefined : 'course'} className="course-link add-course" onClick={onImport}><Plus size={14} />添加课程</button></div>
    <div className="sidebar-bottom"><div className="privacy-card"><ShieldCheck size={17} /><div><strong>数据只在本机</strong><span>自动保存到浏览器</span></div></div><button className={cn('side-nav', view === 'settings' && 'active')} onClick={() => onNavigate('settings')}><Settings size={18} />导出与设置</button>
      <button className="side-nav" aria-label="使用教程" title="使用教程" onClick={onTutorial}><HelpCircle size={18} />使用教程</button>
      <button className={cn('side-nav', view === 'support' && 'active')} aria-current={view === 'support' ? 'page' : undefined} aria-label="捐赠支持" title="捐赠支持" onClick={() => onNavigate('support')}><Heart size={18} />捐赠支持</button>
    </div>
  </aside>;
}

const supportQr = import.meta.env.BASE_URL + 'wechat-support.png';

const tutorialSteps = [
  { title: '打开一门课', target: 'course', text: '打开课程主页就能查看题量、进度和错题。可以从内置的马原题库开始。' },
  { title: '选一种刷题模式', target: 'practice', text: '可选顺序刷题、随机乱序、考前速记或模拟自测。单选可按 A–D 或 1–4 作答，答完按 Enter 或 → 继续。' },
  { title: '把错题再刷一遍', target: 'notebook', text: '答错的题会自动收录。打开对应课程的错题本，就能重刷或标记「已掌握」。' },
  { title: '导入自己的题库', target: 'import', text: '粘贴题目或拖入文件，校对题干、选项和答案后保存。换电脑前，可以在侧栏底部的「导出与设置」备份。' },
  { title: '祝你期末不挂科！', text: '如果「题醒」帮你省下了复习时间，欢迎请我吃个大鸡腿 🍗。捐赠随意，直接开始刷题也可以。' },
];

function Tutorial({ step, onStep, onClose }) {
  const dialog = useRef(null);
  const panel = useRef(null);
  const [placement, setPlacement] = useState(null);
  const lastStep = step === tutorialSteps.length - 1;
  const page = tutorialSteps[step];

  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useLayoutEffect(() => {
    const target = page.target && document.querySelector(`[data-tutorial-target="${page.target}"]`);
    if (!target) {
      setPlacement(null);
      return;
    }

    const container = dialog.current;
    const bubble = panel.current;
    const align = () => {
      const { width, height } = container.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      const edge = 12;
      const gap = 16;
      const bubbleWidth = bubble.offsetWidth;
      const bubbleHeight = bubble.scrollHeight + 2;
      const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
      const fitsRight = width - rect.right >= bubbleWidth + gap + edge;
      const above = rect.top - gap - edge;
      const below = height - rect.bottom - gap - edge;
      const placeAbove = !fitsRight && below < bubbleHeight && above > below;
      const maxHeight = fitsRight ? height - edge * 2 : Math.max(0, placeAbove ? above : below);
      setPlacement({
        target: page.target,
        ring: { left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 },
        bubble: {
          left: fitsRight ? rect.right + gap : clamp(rect.left, edge, width - bubbleWidth - edge),
          top: fitsRight
            ? clamp(rect.top - 12, edge, height - bubbleHeight - edge)
            : placeAbove ? rect.top - gap - Math.min(bubbleHeight, maxHeight) : rect.bottom + gap,
          maxHeight,
        },
      });
    };

    target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    align();
    window.addEventListener('resize', align);
    window.addEventListener('scroll', align, true);
    const observer = new ResizeObserver(align);
    observer.observe(target);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', align);
      window.removeEventListener('scroll', align, true);
    };
  }, [page.target]);

  const spotlight = placement?.target === page.target ? placement : null;
  return <dialog ref={dialog} className="tutorial-dialog" aria-labelledby="tutorial-title" onCancel={event => {
    event.preventDefault();
    onClose();
  }}>
    <div className={spotlight ? 'tutorial-spotlight' : 'tutorial-shade'} style={spotlight?.ring} aria-hidden="true" />
    <section ref={panel} className="setup-modal tutorial-panel" style={spotlight?.bubble}>
      <button type="button" className="modal-close" aria-label="关闭使用教程" onClick={onClose}><X size={18} /></button>
      <p className="eyebrow">使用教程 · {step + 1} / {tutorialSteps.length}</p>
      <div aria-live="polite">
        <h2 id="tutorial-title">{page.title}</h2>
        <p className="tutorial-text">{page.text}</p>
        {lastStep && <figure className="tutorial-qr">
          <img src={supportQr} alt="小西木的微信二维码" width="1120" height="1348" />
          <figcaption>微信扫一扫</figcaption>
        </figure>}
      </div>
      <div className="tutorial-actions">
        <button type="button" className="button ghost" onClick={onClose}>{lastStep ? '关闭' : '跳过'}</button>
        <div>
          {step > 0 && <button type="button" className="button secondary" onClick={() => onStep(step - 1)}>上一步</button>}
          <button type="button" className="button primary" onClick={lastStep ? onClose : () => onStep(step + 1)}>{lastStep ? '开始使用' : '下一步'}</button>
        </div>
      </div>
    </section>
  </dialog>;
}

function SupportPage() {
  return <section className="support-page" aria-labelledby="support-title">
    <div>
      <div className="feature-icon coral"><Heart size={22} /></div>
      <h2 id="support-title">请我吃个大鸡腿 🍗</h2>
      <p>如果「题醒」帮你省下了整理题库的时间，欢迎自愿支持一下。祝你期末顺利，复习过的都考到。</p>
      <p className="support-note">捐赠随意，所有刷题功能都免费。</p>
    </div>
    <figure>
      <img src={supportQr} alt="小西木的微信二维码" width="1120" height="1348" />
      <figcaption>打开微信扫一扫，联系小西木。</figcaption>
    </figure>
  </section>;
}

function Topbar({ state, totals, onTheme, onImport, onPractice, practiceLabel, menuOpen, onMenu }) {
  const today = new Date().toLocaleDateString('zh-CN', { weekday: 'long', month: 'long', day: 'numeric' });
  return <header className="topbar"><button className="icon-button mobile-menu" aria-controls="main-menu" aria-expanded={menuOpen} onClick={onMenu}><Menu size={19} />菜单</button><div><p className="eyebrow">{today}</p><h1>复习工作台</h1></div><div className="top-actions"><div className="top-stat"><Flame size={17} /><span><strong>{totals.rate || 0}%</strong><small>总体正确率</small></span></div><button className="icon-button" onClick={onTheme} aria-label="切换深浅色">{state.settings.theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}</button><button className="button secondary" onClick={onImport}><Upload size={16} />导入题库</button><button className="button primary" onClick={() => onPractice()}><Zap size={16} />{practiceLabel}</button></div></header>;
}

function Overview({ state, totals, onNavigate, onImport, onQuickStart, onPractice, practiceLabel, onCourse, onCourseNotebook, onDeleteCourse }) {
  const bank = activeQuestions(state);
  const latest = state.questions.flatMap(question => question.attempts.map(attempt => ({ attempt, question }))).sort((a, b) => b.attempt.at - a.attempt.at).slice(0, 4);
  const examCount = Math.min(examDefaults.count, examQuestionPool(bank).length);
  return <div className="overview-stack">
    <section className="hero-panel">
      <div className="hero-copy">
        <div className="hero-icon"><BookOpen size={21} /></div>
        <h2>反正都得复习。<br /><em>那就先做一题。</em></h2>
        {state.session && <p>{state.session.label} · 第 {state.session.index + 1} / {state.session.items.length} 题</p>}
        <div className="hero-actions">
          <button className="button light-primary" onClick={onPractice}><Zap size={17} />{practiceLabel}</button>
          <button className="button hero-exam" onClick={() => onQuickStart('exam')} title={`${examCount} 题 · ${examDefaults.duration} 分钟`}><Timer size={17} />模拟自测</button>
          <button className="button hero-wrong" onClick={() => onQuickStart('wrong')}><Bookmark size={17} />错题重刷</button>
        </div>
        <button className="text-button light-text hero-import" onClick={onImport}><Plus size={16} />导入新题库</button>
      </div>
      <div className="hero-orbit" aria-hidden="true">
        <div className="orbit orbit-one" /><div className="orbit orbit-two" />
        <div className="orbit-center"><Target size={29} /></div>
        <div className="orbit-dot dot-a" /><div className="orbit-dot dot-b" /><div className="orbit-dot dot-c" />
      </div>
    </section>
    <section className="metric-grid"><Metric icon={BookOpen} label="题库总量" value={bank.length} suffix="道" detail={state.courses.length + ' 门课程'} /><Metric icon={ListChecks} label="已刷进度" value={Math.round(totals.done / Math.max(bank.length, 1) * 100) + '%'} detail={totals.done + ' / ' + bank.length + ' 道'} progress={totals.done / Math.max(bank.length, 1)} /><Metric icon={Target} label="总体正确率" value={totals.rate === null ? '—' : totals.rate + '%'} detail={totals.rate === null ? '完成几道题后显示' : '来自全部答题记录'} /><Metric icon={Bookmark} label="待消灭错题" value={totals.wrong} suffix="道" detail={totals.wrong ? '点击重刷' : '暂无错题'} accent onClick={() => onQuickStart('wrong')} /></section>
    <div className="section-heading"><div><h3>课程复习进度</h3><p>打开课程查看复习进度和错题</p></div><button className="text-button" onClick={onImport}>管理题库 <ArrowRight size={15} /></button></div>
    <section className="course-grid">{state.courses.map(course => <CourseCard key={course.id} course={course} questions={bank.filter(question => question.courseId === course.id)} onOpen={() => onCourse(course.id)} onNotebook={() => onCourseNotebook(course.id)} onDelete={() => onDeleteCourse(course)} />)}<button className="course-card add-card" onClick={onImport}><div className="add-icon"><Plus size={20} /></div><strong>添加新的课程</strong><span>从文本或文件导入</span></button></section>
    <section className="activity-panel"><div className="panel-title"><div><h3>最近练习</h3></div><button className="text-button" onClick={() => onNavigate('history')}>查看全部 <ArrowRight size={15} /></button></div>{latest.length ? latest.map((item, i) => <div className="activity-row" key={item.attempt.at + '-' + i}><div className={cn('activity-status', item.attempt.correct ? 'success' : 'danger')}>{item.attempt.correct ? <Check size={15} /> : <X size={15} />}</div><div className="activity-main"><strong>{item.question.stem}</strong><span>{courseName(state, item.question.courseId)} · {formatDate(item.attempt.at)}</span></div><span className={item.attempt.correct ? 'text-success' : 'text-danger'}>{item.attempt.correct ? '答对' : '答错'}</span></div>) : <EmptyState text="完成第一道题后，练习记录会显示在这里。" />}</section>
  </div>;
}
function Metric({ icon: ItemIcon, label, value, suffix, detail, progress, accent, onClick }) {
  const Element = onClick ? 'button' : 'div';
  return <Element className={cn('metric-card', accent && 'metric-accent', onClick && 'metric-action')} onClick={onClick} type={onClick ? 'button' : undefined}>
    <span className="metric-top"><span className="metric-icon"><ItemIcon size={16} /></span><span>{label}</span></span>
    <span className="metric-value">{value}<small>{suffix}</small></span>
    <span className="metric-bottom">
      <span>{detail}</span>
      {onClick && <ArrowRight size={13} aria-hidden="true" />}
      {progress !== undefined && <span className="mini-progress"><i style={{ width: progress * 100 + '%' }} /></span>}
    </span>
  </Element>;
}
function CourseCard({ course, questions, onOpen, onNotebook, onDelete }) {
  const itemStats = stats(questions);
  const progress = itemStats.done / Math.max(questions.length, 1);
  return <div className="course-card course-card-link">
    <div className="course-card-head">
      <div className="course-avatar">{course.name.slice(0, 1)}</div>
      <details className="course-menu"><summary className="icon-button small" aria-label={course.name + '的课程菜单'}><MoreHorizontal size={17} /></summary><div>
        <button onClick={onOpen}>打开课程主页</button>
        <button onClick={onNotebook}>查看课程错题</button>
        <button onClick={onDelete}>删除课程</button>
      </div></details>
    </div>
    <h4>{course.name}</h4>
    <p>{questions.length} 道题 · {itemStats.wrong} 道错题待复习</p>
    <div className="course-progress-label"><span>复习进度</span><strong>{Math.round(progress * 100)}%</strong></div>
    <div className="progress"><i style={{ width: progress * 100 + '%' }} /></div>
    <button className="course-start" onClick={onOpen} aria-label={'打开课程主页：' + course.name}>打开课程主页 <ArrowRight size={15} /></button>
  </div>;
}

function CourseHome({ course, questions, onBack, onStart, onNotebook, onImport }) {
  const totals = stats(questions);
  const progress = totals.done / Math.max(questions.length, 1);
  const recent = questions.flatMap(question => question.attempts.map(attempt => ({ question, attempt })))
    .sort((a, b) => b.attempt.at - a.attempt.at).slice(0, 6);
  return <div className="course-home overview-stack">
    <div><button className="back-link" onClick={onBack}><ArrowLeft size={16} />返回总览</button></div>
    <div className="page-intro">
      <div><p className="eyebrow">课程主页</p><h2>{course.name}</h2></div>
      <div className="course-home-actions">
        <button className="button secondary" onClick={onImport}><Upload size={16} />导入到本课程</button>
        <button className="button secondary" onClick={onNotebook}><Bookmark size={16} />本课程错题本</button>
        <button className="button primary" disabled={!questions.length} onClick={onStart}><Zap size={16} />开始刷本课程</button>
      </div>
    </div>
    <section className="metric-grid" aria-label="课程数据">
      <Metric icon={BookOpen} label="题库总量" value={questions.length} suffix="道" />
      <Metric icon={ListChecks} label="已刷进度" value={Math.round(progress * 100) + '%'} detail={totals.done + ' / ' + questions.length + ' 道'} progress={progress} />
      <Metric icon={Target} label="正确率" value={totals.rate === null ? '—' : totals.rate + '%'} />
      <Metric icon={Bookmark} label="待消灭错题" value={totals.wrong} suffix="道" accent />
    </section>
    <section className="activity-panel">
      <div className="panel-title"><h3>本课程最近练习</h3></div>
      {recent.length ? recent.map(({ question, attempt }, index) =>
        <div className="activity-row" key={index}>
          <div className="activity-main"><strong>{question.stem}</strong><span>{formatDate(attempt.at)}</span></div>
          <span className={attempt.correct ? 'text-success' : 'text-danger'}>{attempt.correct ? '答对' : '答错'}</span>
        </div>
      ) : <EmptyState text="本课程还没有练习记录。" />}
    </section>
  </div>;
}
function EmptyState({ text }) { return <div className="empty-state"><FileCheck2 size={22} /><span>{text}</span></div>; }

function PracticeSetup({ state, value, setValue, onClose, onStart }) {
  const pool = activeQuestions(state).filter(question => value.courseId === 'all' || question.courseId === value.courseId);
  const count = value.mode === 'exam' ? examQuestionPool(pool).length : pool.length;
  return <div className="modal-backdrop"><div className="setup-modal"><button className="modal-close" onClick={onClose}><X size={18} /></button><div className="modal-header"><div className="modal-kicker"><Zap size={16} />复习模式</div><h2>选择你的刷题节奏</h2><p>今天想把哪一块知识点掌握得更牢？</p></div><label className="field-label">选择课程<select value={value.courseId} onChange={event => setValue({ ...value, courseId: event.target.value })}><option value="all">全部课程 · {state.questions.length} 题</option>{state.courses.map(course => <option key={course.id} value={course.id}>{course.name} · {state.questions.filter(question => question.courseId === course.id).length} 题</option>)}</select></label><div className="mode-grid">{[['ordered', '顺序刷题', '从头到尾过一遍知识点', ListChecks], ['random', '随机乱序', '题目和选项一起打乱', RotateCcw], ['memory', '考前速记', '直接显示答案和解析', Sparkles], ['exam', '模拟自测', '限时完成，交卷后算分', Timer]].map(item => { const key = item[0]; const ItemIcon = item[3]; return <button key={key} className={cn('mode-card', value.mode === key && 'selected')} onClick={() => setValue({ ...value, mode: key })}><div className="mode-icon"><ItemIcon size={19} /></div><div><strong>{item[1]}</strong><span>{item[2]}</span></div>{value.mode === key && <Check size={17} className="mode-check" />}</button>; })}</div>{value.mode === 'exam' && <div className="exam-options"><label className="field-label">题目数量<input type="number" min="1" max={count} value={Math.min(value.count, count)} onChange={event => setValue({ ...value, count: Math.max(1, Math.min(count, Number(event.target.value))) })} /></label><label className="field-label">答题时间<select value={value.duration} onChange={event => setValue({ ...value, duration: Number(event.target.value) })}><option value="15">15 分钟</option><option value="30">30 分钟</option><option value="40">40 分钟</option><option value="45">45 分钟</option><option value="60">60 分钟</option></select></label></div>}<div className="setup-footer"><span><Keyboard size={15} />支持 1/2/3/4 或 A/B/C/D 快速选项</span><button className="button primary" disabled={!count} onClick={onStart}>开始 {value.mode === 'exam' ? '模拟自测' : '刷题'} <ArrowRight size={16} /></button></div></div></div>;
}

function Practice({ state, currentQuestion, currentOrder, selected, onAnswer, onBack, backLabel, onPrev, onNext, onFinish, onSetup, onPersist, onSaveNote, shortcuts }) {
  useEffect(() => {
    if (!shortcuts) return;
    const listener = event => {
      if (event.isComposing || event.repeat || event.target.closest?.('input,textarea,select,[contenteditable]') ||
        (event.key === 'Enter' && event.target.closest?.('button,summary,a'))) return;
      if (/^[1-8a-h]$/i.test(event.key)) {
        const index = Number.isInteger(Number(event.key)) ? Number(event.key) - 1 : event.key.toLowerCase().charCodeAt(0) - 97;
        if (currentOrder[index]) onAnswer(currentOrder[index]);
      }
      if (event.key === 'Enter' || event.key === 'ArrowRight') onNext();
      if (event.key === 'ArrowLeft') onPrev();
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [currentOrder, onAnswer, onNext, onPrev, shortcuts]);
  if (!state.session || !currentQuestion) return <div className="practice-empty"><div className="empty-illustration"><ListChecks size={28} /></div><h2>准备好开始复习了吗？</h2><p>选择一个模式，掌握你的下一道题。</p><button className="button primary" onClick={onSetup}>选择复习模式 <ArrowRight size={16} /></button></div>;
  const response = state.session.responses[currentQuestion.id];
  const exam = state.session.mode === 'exam';
  const answered = !exam && response !== undefined;
  const correct = answered && sameAnswer(response, currentQuestion.answer);
  const memory = state.session.mode === 'memory';
  const orderIndex = state.session.index + 1;
  const remaining = state.session.deadline ? Math.max(0, state.session.deadline - Date.now()) : 0;
  const timer = String(Math.floor(remaining / 60000)).padStart(2, '0') + ':' + String(Math.floor(remaining % 60000 / 1000)).padStart(2, '0');
  const attempts = questionStats(currentQuestion);
  const persistQuestion = () => {
    const next = structuredClone(state);
    const q = next.questions.find(item => item.id === currentQuestion.id);
    q.favorite = !q.favorite;
    onPersist(next);
  };
  return <div className="practice-wrap"><div className="practice-topline"><button className="back-link" onClick={onBack}><ArrowLeft size={16} />{backLabel}</button><div className="session-label"><span className="session-dot" />{state.session.label}<b>{orderIndex} / {state.session.items.length}</b></div><div className="session-actions">{state.session.mode === 'exam' && <span className={cn('timer', remaining < 60000 && 'urgent')}><Clock3 size={15} />{timer}</span>}<button className="button ghost" onClick={onFinish}>{exam ? '交卷' : '结束练习'}</button></div></div><div className="practice-progress"><i style={{ width: orderIndex / state.session.items.length * 100 + '%' }} /></div><div className="question-layout"><main className="question-main">{!memory && <label className="practice-auto-advance">
    <input
      type="checkbox"
      checked={state.settings.autoNext}
      onChange={event => onPersist({
        ...state,
        settings: { ...state.settings, autoNext: event.target.checked },
      })}
    />
    <span>自动下一题</span>
  </label>}<div className="question-meta"><span>{courseName(state, currentQuestion.courseId)}</span><span className="dot-divider" /><span>第 {currentQuestion.number || orderIndex} 题</span><div className="question-tags"><span>已做 {attempts.attempts} 次</span><span className={attempts.wrong ? 'danger-tag' : ''}>错 {attempts.wrong} 次</span>{currentQuestion.favorite && <Bookmark size={14} fill="currentColor" />}</div></div><div className="question-heading">
    <span className={cn('question-type', currentQuestion.answer.length > 1 && 'question-type-multiple')}>
      {currentQuestion.answer.length > 1 ? '多选题' : '单选题'}
    </span>
    <h2 className="question-title">{currentQuestion.stem}</h2>
  </div><div key={currentQuestion.id + "-options"} className="options-list">{currentOrder.map((key, index) => { const choice = currentQuestion.choices.find(item => item.key === key); const picked = selected.includes(key); const isCorrect = currentQuestion.answer.includes(key); const isWrong = answered && picked && !isCorrect; return <button key={key} aria-pressed={picked} className={cn('option-button', picked && 'picked', (answered || memory) && isCorrect && 'correct', isWrong && 'incorrect')} disabled={answered || memory} onClick={() => onAnswer(key)}><span className="option-key">{key}</span><span className="option-text">{choice.text}</span>{(answered || memory) && isCorrect && <Check size={18} className="option-result" />}{isWrong && <X size={18} className="option-result" />}</button>; })}</div>{!memory && !answered && currentQuestion.answer.length > 1 && (!exam || (state.settings.autoNext && orderIndex < state.session.items.length)) && <button className="button primary submit-answer" disabled={!selected.length} onClick={() => onAnswer()}>提交答案</button>}{(answered || memory) && <div className={cn('explanation-box', correct ? 'is-correct' : memory ? 'is-memory' : 'is-wrong')}><div className="explanation-title">{memory ? <Sparkles size={17} /> : correct ? <Check size={17} /> : <X size={17} />} {memory ? '正确答案' : correct ? '回答正确' : '再看一眼这道题'}</div><strong>答案：{currentQuestion.answer.join('、')}</strong>{currentQuestion.explanation && <p>{currentQuestion.explanation}</p>}</div>}<PracticeNote key={currentQuestion.id} value={currentQuestion.note} onSave={onSaveNote} /><div className="question-footer"><button className="text-button" onClick={persistQuestion}><Bookmark size={16} fill={currentQuestion.favorite ? 'currentColor' : 'none'} />{currentQuestion.favorite ? '已收藏' : '收藏这道题'}</button><div><button className="button secondary" disabled={state.session.index === 0} onClick={onPrev}><ArrowLeft size={16} />上一题</button><button className="button primary" onClick={state.session.index === state.session.items.length - 1 ? onFinish : onNext}>{state.session.index === state.session.items.length - 1 ? exam ? '交卷' : '完成练习' : '下一题'}<ArrowRight size={16} /></button></div></div></main><aside className="question-rail"><div className="rail-card"><div className="rail-title"><span>答题卡</span><small>{Object.values(state.session.responses).filter(items => items.length).length} / {state.session.items.length}</small></div><div className="question-dots">{state.session.items.map((item, index) => { const q = state.questions.find(question => question.id === item.id); const res = state.session.responses[item.id]; return <button key={item.id} className={cn(index === state.session.index && 'current', exam && res?.length && 'filled', !exam && res && sameAnswer(res, q.answer) && 'right', !exam && res && !sameAnswer(res, q.answer) && 'wrong')} onClick={() => { const next = structuredClone(state); next.session.index = index; onPersist(next); }}>{index + 1}</button>; })}</div></div><div className="rail-card tips-card"><div className="rail-title"><span><Keyboard size={15} />快捷操作</span></div><p><kbd>1</kbd>–<kbd>{currentOrder.length}</kbd> 选择选项</p><p><kbd>Enter</kbd> 下一题</p><p><kbd>←</kbd><kbd>→</kbd> 切换题目</p></div></aside></div></div>;
}


function PracticeNote({ value, onSave }) {
  const [note, setNote] = useState(value);
  return <div className="practice-note"><label>记忆口诀或易错点<input value={note} onChange={event => setNote(event.target.value)} /></label><button className="button secondary" disabled={note === value} onClick={() => onSave(note)}>保存笔记</button></div>;
}

function History({ state }) {
  const entries = state.questions.flatMap(question => question.attempts.map(attempt => ({ question, attempt }))).sort((a, b) => b.attempt.at - a.attempt.at);
  return <section className="activity-panel"><div className="panel-title"><h2>练习记录</h2></div>{entries.length ? entries.map(({ question, attempt }, index) => <div className="activity-row" key={index}><div className="activity-main"><strong>{question.stem}</strong><span>{courseName(state, question.courseId)} · {formatDate(attempt.at)}</span></div><span className={attempt.correct ? 'text-success' : 'text-danger'}>{attempt.correct ? '答对' : '答错'}</span></div>) : <EmptyState text="完成第一道题后，练习记录会显示在这里。" />}</section>;
}

function ExamResult({ result, onNotebook }) {
  return <section className="activity-panel"><div className="panel-title"><div><h2>模拟自测结果</h2><p>答对 {result.total - result.missed.length} / {result.total} 道 · {Math.round((result.total - result.missed.length) * 100 / result.total)} 分</p></div><button className="button secondary" onClick={onNotebook}>去错题本</button></div>{result.missed.map(({ question, response }) => <div className="activity-row" key={question.id}><div className="activity-main"><strong>{question.stem}</strong><span>你的答案：{response.join('、') || '未作答'} · 正确答案：{question.answer.map(key => key + '. ' + question.choices.find(choice => choice.key === key).text).join('；')}</span>{question.explanation && <p>{question.explanation}</p>}</div></div>)}</section>;
}

function notebookGroups(state) {
  const byCourse = new Map();
  for (const question of state.questions) {
    if (!question.inNotebook) continue;
    if (!byCourse.has(question.courseId)) byCourse.set(question.courseId, []);
    byCourse.get(question.courseId).push(question);
  }
  return state.courses.map(course => ({ course, questions: byCourse.get(course.id) || [] }));
}

function PrintNotebook({ state }) {
  const groups = notebookGroups(state).filter(group => group.questions.length);
  return <section className="print-notebook"><h1>错题卷</h1>
    {!groups.length && <p>当前没有错题。</p>}
    {groups.map(({ course, questions }) => <section key={course.id}>
      <h2>{course.name}</h2>
      {questions.map((question, index) => <article key={question.id}>
        <h3>{index + 1}. {question.stem}</h3>
        {question.choices.map(choice => <p key={choice.key}>{choice.key}. {choice.text}</p>)}
        <p>错选记录：{question.attempts.filter(attempt => !attempt.correct).map(attempt => attempt.selected.join('、') || '未作答').join('；')}</p>
        <p>正确答案：{question.answer.join('、')}</p><p>解析：{question.explanation || '暂无解析'}</p>
      </article>)}
    </section>)}
  </section>;
}

function NotebookCourses({ state, onCourse }) {
  const groups = notebookGroups(state);
  return <section className="notebook-view">
    <div className="page-intro"><div><h2>错题本</h2><p>选择一门课程查看错题。</p></div></div>
    {state.courses.length ? <div className="course-grid notebook-courses">
      {groups.map(({ course, questions }) => <button key={course.id} className="course-card notebook-course-card" onClick={() => onCourse(course.id)}>
        <div className="course-avatar"><Bookmark size={18} /></div>
        <h3>{course.name}</h3><p>{questions.length} 道错题</p>
        <span className="course-start">查看错题 <ArrowRight size={15} /></span>
      </button>)}
    </div> : <EmptyState text="导入课程后，可按课程查看错题。" />}
  </section>;
}

function Notebook({ state, course, onBack, filter, setFilter, searchTerm, setSearchTerm, sortWrong, setSortWrong, onStart, onPersist, notify }) {
  const courseQuestions = state.questions.filter(question => question.courseId === course.id);
  const wrongQuestions = courseQuestions.filter(question => question.inNotebook);
  const questions = wrongQuestions.filter(question => filter === 'all' || wrongCount(question) >= Number(filter))
    .filter(question => question.stem.includes(searchTerm.trim()))
    .sort((a, b) => sortWrong ? wrongCount(b) - wrongCount(a) : b.attempts.length - a.attempts.length);
  const remove = async question => {
    const next = structuredClone(state);
    next.questions.find(item => item.id === question.id).inNotebook = false;
    if (await onPersist(next)) notify('已从错题本移出。');
  };
  return <div className="notebook-view">
    <button className="back-link" onClick={onBack}><ArrowLeft size={16} />返回错题本课程列表</button>
    <div className="page-intro">
      <div><p className="eyebrow coral">课程错题本</p><h2>{course.name}</h2></div>
      <button className="button primary" disabled={!questions.length} onClick={() => onStart(questions)}><RotateCcw size={16} />重刷当前错题</button>
    </div>
    <div className="notebook-toolbar">
      <div className="search-field"><Search size={16} /><input value={searchTerm} onChange={event => setSearchTerm(event.target.value)} placeholder="搜索本课程错题" /></div>
      <div className="filter-tabs">{[['all', '全部'], ['2', '错 2 次以上'], ['3', '错 3 次以上']].map(([key, label]) => <button key={key} className={filter === key ? 'selected' : ''} onClick={() => setFilter(key)}>{label}</button>)}</div>
      <button className={cn('sort-button', sortWrong && 'selected')} onClick={() => setSortWrong(!sortWrong)}><BarChart3 size={15} />按错误次数</button>
    </div>
    <div className="notebook-summary">
      <div><Bookmark size={20} /><strong>{questions.length}</strong><span>当前错题</span></div>
      <div><Flame size={20} /><strong>{wrongQuestions.filter(question => wrongCount(question) >= 2).length}</strong><span>顽固错题</span></div>
      <div><Target size={20} /><strong>{courseQuestions.filter(question => question.streak >= 2).length}</strong><span>已连续答对 2 次</span></div>
    </div>
    <div className="notebook-list">{questions.length ? questions.map((question, index) =>
      <NotebookRow key={question.id} index={index} state={state} question={question} onRemove={() => remove(question)} onPersist={onPersist} />
    ) : <EmptyState text={wrongQuestions.length ? '没有符合当前条件的错题。' : '本课程还没有错题。'} />}</div>
  </div>;
}

function NotebookRow({ state, question, index, onRemove, onPersist }) {
  const [expanded, setExpanded] = useState(index === 0);
  const [note, setNote] = useState(question.note);
  const saveNote = () => {
    if (note === question.note) return;
    const next = structuredClone(state);
    next.questions.find(item => item.id === question.id).note = note;
    onPersist(next);
  };
  return <article className="notebook-row"><div className="notebook-row-top"><div className="notebook-index">{String(index + 1).padStart(2, '0')}</div><div className="notebook-question"><div className="notebook-labels"><span>{courseName(state, question.courseId)}</span><b>错 {wrongCount(question)} 次</b><small>已做 {question.attempts.length} 次</small></div><h3>{question.stem}</h3><div className="answer-line"><span>正确答案 {question.answer.join('、')}</span>{question.streak > 0 && <span className="streak">连续答对 {question.streak} 次</span>}</div></div><button className="icon-button small" onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronDown size={17} /> : <ArrowRight size={17} />}</button></div>{expanded && <div className="notebook-detail"><div className="notebook-choices">{question.choices.map(choice => <div key={choice.key} className={cn('notebook-choice', question.answer.includes(choice.key) && 'correct')}><b>{choice.key}</b><span>{choice.text}</span>{question.answer.includes(choice.key) && <Check size={15} />}</div>)}</div>{question.explanation && <div className="detail-explanation"><strong>解析</strong><p>{question.explanation}</p></div>}<div className="note-row"><Pencil size={15} /><input value={note} onChange={event => setNote(event.target.value)} onBlur={saveNote} placeholder="写下你的口诀或易错点…" /><button className="text-button" onClick={saveNote}>保存笔记</button><button className="mastered-button" onClick={onRemove}><Check size={15} />已掌握，移出错题本</button></div></div>}</article>;
}

function ImportLanding({ onOpen }) { return <div className="import-landing"><div className="page-intro"><div><p className="eyebrow">题库管理</p><h2>把资料，变成可复习的题目。</h2><p>从 Word、PDF、微信群文档复制过来，剩下的交给识别器。</p></div><button className="button primary" onClick={onOpen}><Upload size={17} />开始导入</button></div><div className="import-feature-grid"><ImportFeature icon={FileText} tone="lime" title="直接粘贴" text="支持 1.、1、(1)、【1】等题号和 A.、A、A) 等选项写法。" /><ImportFeature icon={FileArchive} tone="blue" title="拖入文件" text="兼容 TXT、MD、DOCX、XLSX 和 CSV，适合整理好的历年题库。" /><ImportFeature icon={FileCheck2} tone="coral" title="可视化校对" text="识别结果会先展示在页面上，你可以直接改题干、选项和答案。" /></div><div className="format-example"><div><h3>常见格式示例</h3><p>支持答案紧跟题目，也支持文末集中答案。</p></div><pre>{'1. 资本主义经济危机的实质是？\nA. 生产相对过剩\nB. 生产绝对过剩\nC. 消费不足\nD. 失业增加\n答案：A\n解析：危机的根本原因是资本主义基本矛盾。'}</pre></div></div>; }
function ImportFeature({ icon: ItemIcon, tone, title, text }) { return <div className="import-feature-card"><div className={'feature-icon ' + tone}><ItemIcon size={20} /></div><h3>{title}</h3><p>{text}</p></div>; }

function ImportModal({ drafts, text, course, notice, setCourse, saving, setText, updateDraft, updateChoice, removeDraft, onClose, onSave, onFile, fileRef }) {
  const [tab, setTab] = useState('paste');
  const validCount = drafts.filter(validDraft).length;
  const invalidCount = drafts.length - validCount;
  const drop = event => { event.preventDefault(); const file = event.dataTransfer.files?.[0]; if (file) onFile(file); };
  return <div className="modal-backdrop"><div className="import-modal"><div className="modal-header import-header"><div><div className="modal-kicker"><Upload size={16} />题库导入</div><h2>把资料带进来</h2><p>先解析，再校对，确认无误后保存到课程。</p></div><button className="modal-close" onClick={onClose}><X size={18} /></button></div><div className="import-tabs"><button className={tab === 'paste' ? 'active' : ''} onClick={() => setTab('paste')}><FileText size={17} />直接粘贴文本</button><button className={tab === 'file' ? 'active' : ''} onClick={() => setTab('file')}><FolderOpen size={17} />拖拽上传文件</button></div>{tab === 'paste' ? <div className="paste-area"><textarea value={text} onChange={event => setText(event.target.value)} placeholder={'从 Word、PDF 或微信群文档里复制题库，粘贴到这里…\n\n支持：\n1. 题号 / A. 选项 / 答案：B\n2、题号 / A、选项\n文末答案汇总：1-5: ABCDA'} /><div className="paste-footer"><span>识别器会自动识别题号、选项、答案和解析</span><button className="button primary" onClick={() => setText(text)}>解析题库 <Sparkles size={16} /></button></div></div> : <div className="drop-area" onDragOver={event => event.preventDefault()} onDrop={drop} onClick={() => fileRef.current?.click()}><input ref={fileRef} type="file" hidden accept=".txt,.md,.docx,.xlsx,.csv" onChange={event => {
  const file = event.currentTarget.files?.[0];
  event.currentTarget.value = '';
  if (file) onFile(file);
}} /><div className="drop-icon"><Upload size={24} /></div><h3>拖拽文件到这里</h3><p>或点击选择文件 · TXT / MD / DOCX / XLSX / CSV</p><button className="button secondary" onClick={event => { event.stopPropagation(); fileRef.current?.click(); }}>选择文件</button></div>}{notice && <div className="import-notice" role="status">{notice}</div>}{drafts.length > 0 && <div className="draft-section"><div className="draft-heading"><div><h3>校对识别结果</h3><span>{validCount} 道有效题目{invalidCount > 0 && ` · ${invalidCount} 道需要校对`}</span></div></div><div className="draft-list">{drafts.map((draft, index) => <div className="draft-card" key={index}><div className="draft-card-head"><span className="draft-number">第 {index + 1} 题</span><button className="icon-button small" onClick={() => removeDraft(index)}><Trash2 size={15} /></button></div><input className="draft-stem" value={draft.stem} onChange={event => updateDraft(index, 'stem', event.target.value)} /><div className="draft-choices">{draft.choices.map((choice, choiceIndex) => <div className="draft-choice" key={choiceIndex}><b>{choice.key}</b><input value={choice.text} onChange={event => updateChoice(index, choiceIndex, event.target.value)} /></div>)}</div><div className="draft-bottom"><label>答案 <input value={draft.answer} onChange={event => updateDraft(index, 'answer', event.target.value.toUpperCase())} /></label><label className="draft-explanation">解析 <input value={draft.explanation} onChange={event => updateDraft(index, 'explanation', event.target.value)} /></label><span className={validDraft(draft) ? 'valid-mark' : 'invalid-mark'}>{validDraft(draft) ? <><Check size={14} />格式有效</> : '检查题干、选项或答案字母'}</span></div></div>)}</div></div>}<div className="modal-footer">{validCount ? <label className="course-input"><span>保存到课程</span><input value={course} onChange={event => setCourse(event.target.value)} placeholder="未分类题库" /></label> : <span>{drafts.length ? '请先校对至少一道题的选项和答案' : '请先导入包含选项和答案的题库'}</span>}<button className="button primary" disabled={saving || !validCount} onClick={onSave}>{saving ? '正在保存…' : validCount && invalidCount ? `仅保存 ${validCount} 道有效题目` : '确认并保存题库'} <ArrowRight size={16} /></button></div></div></div>;
}

function SettingsView({ state, onPersist, notify }) {
  const inputRef = useRef(null);
  const exportAll = () => download('题醒-全部数据.json', JSON.stringify({ format: 'study-review', version: 1, exportedAt: Date.now(), data: state }, null, 2), 'application/json');
  const exportNotebook = type => {
    const markdown = type === 'md';
    const body = notebookGroups(state).filter(group => group.questions.length)
      .map(({ course, questions }) => {
        const entries = questions.map((question, index) => [
          (index + 1) + '. ' + question.stem,
          ...question.choices.map(choice => choice.key + '. ' + choice.text),
          '错题记录：错 ' + wrongCount(question) + ' 次',
          '正确答案：' + question.answer.join('、'),
          '解析：' + (question.explanation || '暂无解析'),
        ].join('\n'));
        return (markdown ? '## ' : '') + course.name + '\n\n' + entries.join('\n\n');
      }).join('\n\n');
    download('题醒-错题本.' + type, (markdown ? '# 错题本\n\n' : '') + (body || '当前没有错题。'), markdown ? 'text/markdown' : 'text/plain');
  };
  const importBackup = async file => {
    try {
      const safe = backupData(JSON.parse(await file.text()));
      installMarxismBank(safe);
      if (await onPersist(safe)) notify('数据恢复成功。');
    } catch (error) {
      notify(error.message || '恢复失败，请检查文件。');
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };
  const clearRecords = async () => {
    if (!window.confirm('确定删除所有课程的答题记录和错题记录，并结束当前练习？题库、收藏和笔记会保留。此操作无法撤销。')) return;
    const next = structuredClone(state);
    clearPracticeRecords(next);
    if (await onPersist(next)) notify('做题记录已删除。');
  };
  const hasRecords = Boolean(state.session || state.completedSessions.length ||
    state.questions.some(question => question.attempts.length || question.streak || question.inNotebook));
  return <div className="settings-view"><div className="page-intro"><div><p className="eyebrow">本地工作台</p><h2>导出与设置</h2><p>掌握你的数据、快捷操作和复习偏好。</p></div></div><div className="settings-grid"><SettingCard icon={CloudDownload} tone="blue" title="数据备份" text="换电脑前把题库和练习记录一起带走。"><button className="button secondary" onClick={exportAll}><Download size={16} />导出全部数据 (.json)</button><button className="button secondary" onClick={() => inputRef.current?.click()}><Upload size={16} />导入恢复</button><input ref={inputRef} hidden type="file" accept=".json" onChange={event => event.target.files?.[0] && importBackup(event.target.files[0])} /></SettingCard><SettingCard icon={Bookmark} tone="coral" title="错题本导出" text="生成适合打印和分享的错题卷。"><button className="button secondary" onClick={() => exportNotebook('txt')}><FileText size={16} />导出 TXT</button><button className="button secondary" onClick={() => exportNotebook('md')}><FileText size={16} />导出 Markdown</button><button className="button secondary" onClick={() => window.print()}><FileText size={16} />打印错题卷</button></SettingCard><section className="settings-card full"><div className="settings-card-head"><div className="feature-icon lime"><Keyboard size={20} /></div><div><h3>复习偏好</h3><p>把刷题节奏调整成最适合你的样子。</p></div></div><Preference title="自动下一题" text="普通刷题答对后、模拟自测提交答案后，停留 0.5 秒再进入下一题" checked={state.settings.autoNext} onChange={checked => onPersist({ ...state, settings: { ...state.settings, autoNext: checked } })} /><Preference title="连续答对 2 次移出错题本" text="掌握后自动从错题列表消失" checked={state.settings.autoRemove} onChange={checked => onPersist({ ...state, settings: { ...state.settings, autoRemove: checked } })} /><Preference title="深色模式" text="夜间复习时保护眼睛" checked={state.settings.theme === 'dark'} onChange={checked => onPersist({ ...state, settings: { ...state.settings, theme: checked ? 'dark' : 'light' } })} /></section><SettingCard icon={Trash2} tone="coral" title="做题记录" text="清空本机所有课程的答题进度和错题记录，保留题库、收藏和笔记。"><button className="button secondary danger-action" disabled={!hasRecords} onClick={clearRecords}><Trash2 size={16} />删除做题记录</button></SettingCard></div><div className="local-note"><ShieldCheck size={18} /><div><strong>隐私和本地存储</strong><p>所有题库、答题记录、笔记都保存在当前浏览器的 IndexedDB 中。没有账号，也不会上传到服务器。</p></div></div></div>;
}
function SettingCard({ icon: ItemIcon, tone, title, text, children }) { return <section className="settings-card"><div className="settings-card-head"><div className={'feature-icon ' + tone}><ItemIcon size={20} /></div><div><h3>{title}</h3><p>{text}</p></div></div><div className="settings-actions">{children}</div></section>; }
function Preference({ title, text, checked, onChange }) { return <div className="preference-row"><div><strong>{title}</strong><span>{text}</span></div><button className={cn('toggle', checked && 'on')} onClick={() => onChange(!checked)} role="switch" aria-checked={checked}><span /></button></div>; }

createRoot(document.getElementById('root')).render(<App />);
