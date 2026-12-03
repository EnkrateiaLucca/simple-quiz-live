import { parseQuiz } from './parser.js';

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'quiz-settings';
const MAX_FILE_BYTES = 1_000_000;
const DEFAULTS = { theme: 'system', shuffleQuestions: false, shuffleOptions: false, instantFeedback: true, timerMinutes: 0 };
const TYPE_LABELS = { mc: 'multiple choice', tf: 'true/false', open: 'open-ended' };

const state = {
  quiz: null,        // { title, questions }
  items: [],         // questions for this run, shuffled if enabled
  current: 0,
  phase: 'answer',   // 'answer' | 'review' | 'grade'
  responses: [],     // { given, correct } or null while unanswered
  deadline: null,
  timerId: null,
  settings: loadSettings(),
};

// ---------- helpers ----------

function el(tag, props = {}, text) {
  const node = Object.assign(document.createElement(tag), props);
  if (text != null) node.textContent = text;
  return node;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function show(id) {
  for (const s of ['home', 'quiz', 'results']) $(s).hidden = s !== id;
  window.scrollTo(0, 0);
}

// ---------- settings ----------

function loadSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

function saveSettings() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings)); } catch {}
}

function applyTheme() {
  const t = state.settings.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}

function openSettings() {
  const f = $('settings-form').elements;
  const s = state.settings;
  f.theme.value = s.theme;
  f.shuffleQuestions.checked = s.shuffleQuestions;
  f.shuffleOptions.checked = s.shuffleOptions;
  f.instantFeedback.checked = s.instantFeedback;
  f.timerMinutes.value = s.timerMinutes;
  $('settings').showModal();
}

function readSettings() {
  const f = $('settings-form').elements;
  state.settings = {
    theme: f.theme.value,
    shuffleQuestions: f.shuffleQuestions.checked,
    shuffleOptions: f.shuffleOptions.checked,
    instantFeedback: f.instantFeedback.checked,
    timerMinutes: Math.min(600, Math.max(0, Math.floor(Number(f.timerMinutes.value) || 0))),
  };
  saveSettings();
  applyTheme();
}

// ---------- home ----------

async function loadFile(file) {
  if (!file) return;
  let result;
  if (file.size > MAX_FILE_BYTES) {
    result = { errors: ['The file is larger than 1 MB.'] };
  } else {
    try {
      result = parseQuiz(await file.text(), file.name.replace(/\.[^.]+$/, ''));
    } catch {
      result = { errors: ['The file could not be read as text.'] };
    }
  }

  const errorBox = $('errors');
  if (result.errors.length) {
    state.quiz = null;
    $('summary').hidden = true;
    const list = el('ul');
    for (const msg of result.errors) list.append(el('li', {}, msg));
    errorBox.replaceChildren(el('p', {}, `Could not load ${file.name}:`), list);
    errorBox.hidden = false;
    return;
  }

  state.quiz = { title: result.title, questions: result.questions };
  errorBox.hidden = true;
  $('summary-title').textContent = result.title;
  const n = result.questions.length;
  $('summary-count').textContent = `${n} question${n === 1 ? '' : 's'}`;
  $('summary').hidden = false;
  $('start').focus();
}

function resetHome() {
  state.quiz = null;
  $('summary').hidden = true;
  $('errors').hidden = true;
  show('home');
}

// ---------- quiz ----------

function startQuiz() {
  const s = state.settings;
  const questions = s.shuffleQuestions ? shuffle(state.quiz.questions) : state.quiz.questions;
  state.items = questions.map((q) => (q.type === 'mc' && s.shuffleOptions ? { ...q, options: shuffle(q.options) } : q));
  state.current = 0;
  state.responses = state.items.map(() => null);
  startTimer();
  renderQuestion();
  show('quiz');
  $('question-fieldset').querySelector('input, textarea')?.focus();
}

function startTimer() {
  clearInterval(state.timerId);
  const minutes = state.settings.timerMinutes;
  $('timer').hidden = minutes <= 0;
  state.deadline = minutes > 0 ? Date.now() + minutes * 60_000 : null;
  if (!state.deadline) return;
  tick();
  state.timerId = setInterval(tick, 1000);
}

function tick() {
  const left = Math.max(0, state.deadline - Date.now());
  const secs = Math.ceil(left / 1000);
  const timer = $('timer');
  timer.textContent = `⏱ ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  timer.classList.toggle('low', secs <= 30);
  if (left <= 0) finish();
}

function currentValue() {
  return String(new FormData($('question-form')).get('answer') ?? '').trim();
}

function renderQuestion() {
  const q = state.items[state.current];
  const total = state.items.length;
  state.phase = 'answer';

  $('progress-text').textContent = `Question ${state.current + 1} of ${total}`;
  setProgress(state.current);
  $('question-text').textContent = q.text;
  $('question-fieldset').disabled = false;

  const feedback = $('feedback');
  feedback.className = 'feedback';
  feedback.replaceChildren();

  const area = $('answer-area');
  area.replaceChildren();
  if (q.type === 'open') {
    const textarea = el('textarea', { id: 'open-answer', name: 'answer', rows: 4 });
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        $('question-form').requestSubmit();
      }
    });
    const hint = el('p', { className: 'hint muted small' });
    hint.append(el('kbd', {}, '⌘ Enter'), ' or ', el('kbd', {}, 'Ctrl Enter'), ' to submit');
    area.append(el('label', { htmlFor: 'open-answer', className: 'field-label' }, 'Your answer'), textarea, hint);
  } else {
    const options = q.type === 'tf' ? ['True', 'False'] : q.options;
    options.forEach((text, i) => {
      const label = el('label', { className: 'option' });
      const key = el('span', { className: 'key' }, String.fromCharCode(65 + i));
      key.setAttribute('aria-hidden', 'true');
      label.append(el('input', { type: 'radio', name: 'answer', value: text, className: 'visually-hidden' }), key, el('span', {}, text));
      area.append(label);
    });
  }

  $('actions').replaceChildren(el('button', { type: 'submit', className: 'btn primary', disabled: true }, 'Submit'));
}

function setProgress(done) {
  $('progress-bar').style.transform = `scaleX(${done / state.items.length})`;
}

// Mark the right option green and a wrong pick red.
function revealOptions(given, answer) {
  for (const label of $('answer-area').querySelectorAll('.option')) {
    const value = label.querySelector('input').value;
    const key = label.querySelector('.key');
    if (value === answer) { label.dataset.state = 'correct'; key.textContent = '✓'; }
    else if (value === given) { label.dataset.state = 'wrong'; key.textContent = '✗'; }
  }
}

function setFeedback(kind, lines) {
  const feedback = $('feedback');
  feedback.className = `feedback ${kind}`;
  feedback.replaceChildren(...lines.map(([label, text]) => {
    const p = el('p');
    if (label) p.append(el('span', { className: 'label' }, label), ' ');
    p.append(text);
    return p;
  }));
}

function actionButton(text, className, onClick) {
  const btn = el('button', { type: 'button', className: `btn ${className}` }, text);
  btn.addEventListener('click', onClick);
  return btn;
}

function onSubmit(e) {
  e.preventDefault();
  if (state.phase !== 'answer') return;
  const given = currentValue();
  if (!given) return;

  const q = state.items[state.current];
  $('question-fieldset').disabled = true;
  setProgress(state.current + 1);
  const isLast = state.current === state.items.length - 1;

  if (q.type === 'open') {
    state.phase = 'grade';
    setFeedback('', [['Model answer', q.answer]]);
    const right = actionButton('✓ I got it right', 'ok', () => record(given, true));
    const wrong = actionButton('✗ I got it wrong', 'bad', () => record(given, false));
    $('actions').replaceChildren(right, wrong);
    right.focus();
    return;
  }

  const correct = given === q.answer;
  state.responses[state.current] = { given, correct };
  if (!state.settings.instantFeedback) return next();

  state.phase = 'review';
  revealOptions(given, q.answer);
  setFeedback(correct ? 'ok' : 'bad', correct
    ? [['✓ Correct', '']]
    : [['✗ Incorrect.', ''], ['Correct answer:', q.answer]]);
  const nextBtn = actionButton(isLast ? 'See results' : 'Next', 'primary', next);
  $('actions').replaceChildren(nextBtn);
  nextBtn.focus();
}

function record(given, correct) {
  state.responses[state.current] = { given, correct };
  next();
}

function next() {
  if (state.current + 1 >= state.items.length) return finish();
  state.current++;
  renderQuestion();
  $('question-fieldset').querySelector('input, textarea')?.focus();
}

function finish() {
  clearInterval(state.timerId);
  state.deadline = null;
  state.responses = state.responses.map((r) => r ?? { given: '(no answer)', correct: false });
  renderResults();
  show('results');
}

// ---------- results ----------

function renderResults() {
  const total = state.items.length;
  const right = state.responses.filter((r) => r.correct).length;
  const pct = Math.round((right / total) * 100);
  $('score').textContent = `${right} / ${total} correct (${pct}%)`;
  $('score-pct').textContent = `${pct}%`;
  $('score-message').textContent = pct >= 80 ? 'Great job!' : pct >= 50 ? 'Nice effort' : 'Keep practicing';

  // Ring chart: reset to 0, then fill on the next frame so the transition plays.
  const ring = $('score-ring');
  ring.style.setProperty('--pct', 0);
  requestAnimationFrame(() => requestAnimationFrame(() => ring.style.setProperty('--pct', pct)));

  $('review').replaceChildren(...state.items.map((q, i) => {
    const r = state.responses[i];
    const li = el('li', { className: r.correct ? 'ok' : 'bad' });
    li.style.setProperty('--i', Math.min(i, 12)); // stagger, capped so long quizzes don't drag
    const head = el('div', { className: 'review-head' });
    head.append(el('p', { className: 'q' }, `${i + 1}. ${q.text}`), el('span', { className: 'pill' }, r.correct ? '✓ Correct' : '✗ Incorrect'));
    li.append(head, reviewRow('Your answer', r.given));
    if (r.given !== q.answer) li.append(reviewRow('Correct answer', q.answer));
    return li;
  }));
}

function reviewRow(label, value) {
  const row = el('p', { className: 'row' });
  row.append(el('span', { className: 'row-label' }, label), el('span', {}, value));
  return row;
}

function csvCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // block spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
}

function exportCsv() {
  const header = ['number', 'type', 'question', 'your_answer', 'correct_answer', 'result'];
  const rows = state.items.map((q, i) => {
    const r = state.responses[i];
    return [i + 1, TYPE_LABELS[q.type], q.text, r.given, q.answer, r.correct ? 'correct' : 'incorrect'];
  });
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');

  const slug = state.quiz.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'quiz';
  const date = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = el('a', { href: url, download: `${slug}-results-${date}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// ---------- share / QR ----------

const QR_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';
const QR_SRI = 'sha384-mZT2gIty7ZDdOGkxfP6joZcYdMW1Jvj9dRlfpTmaJAKKXTqzygtB22k7FLe+KZC1';
let qrLib = null;

// Load the QR library only the first time someone opens the dialog.
function loadQrLib() {
  qrLib ??= new Promise((resolve, reject) => {
    const script = el('script', { src: QR_SRC, integrity: QR_SRI, crossOrigin: 'anonymous' });
    script.onload = () => resolve(window.qrcode);
    script.onerror = () => { qrLib = null; script.remove(); reject(new Error('QR library failed to load')); };
    document.head.append(script);
  });
  return qrLib;
}

async function openShare() {
  const url = location.origin + location.pathname;
  $('share-url').textContent = url;
  $('share-local').hidden = !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  $('share').showModal();
  try {
    const qr = (await loadQrLib())(0, 'M');
    qr.addData(url);
    qr.make();
    $('qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true }); // our own URL, not user input
  } catch {
    $('qr').textContent = 'Could not load the QR code. Use the link below.';
  }
}

async function copyUrl() {
  const btn = $('copy-url');
  try {
    await navigator.clipboard.writeText($('share-url').textContent);
    btn.textContent = 'Copied';
  } catch {
    btn.textContent = 'Copy failed';
  }
  setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
}

// ---------- wiring ----------

$('open-share').addEventListener('click', openShare);
$('copy-url').addEventListener('click', copyUrl);

applyTheme();

$('open-settings').addEventListener('click', openSettings);
$('settings-form').addEventListener('input', readSettings);

$('file-input').addEventListener('change', (e) => {
  loadFile(e.target.files[0]);
  e.target.value = ''; // allow re-selecting the same file
});

const dropzone = $('dropzone');
for (const type of ['dragenter', 'dragover']) {
  dropzone.addEventListener(type, (e) => { e.preventDefault(); dropzone.classList.add('dragging'); });
}
for (const type of ['dragleave', 'drop']) {
  dropzone.addEventListener(type, () => dropzone.classList.remove('dragging'));
}
dropzone.addEventListener('drop', (e) => { e.preventDefault(); loadFile(e.dataTransfer.files[0]); });
// Stop the browser from opening files dropped outside the drop zone.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

$('start').addEventListener('click', startQuiz);
$('question-form').addEventListener('submit', onSubmit);
$('question-form').addEventListener('input', () => {
  const submit = $('actions').querySelector('[type="submit"]');
  if (submit) submit.disabled = !currentValue();
});

$('retake').addEventListener('click', startQuiz);
$('new-quiz').addEventListener('click', resetHome);
$('export').addEventListener('click', exportCsv);
