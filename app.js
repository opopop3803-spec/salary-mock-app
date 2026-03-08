/**
 * 給与検定 模擬試験アプリ
 * 静的HTML/CSS/JSで動作する一問一答式の模擬試験
 * exams.json を読み込み、複数模試（A/B/C…）を選択して受験可能
 */

// ============================================
// State
// ============================================
const state = {
  examList: [],        // exams.json から読み込んだ模試一覧
  examMeta: null,      // 選択中の模試メタデータ
  questions: [],       // 問題データ配列
  currentIndex: 0,     // 現在の問題インデックス
  answers: {},         // { question_id: chosenIndex(1-based) }
  flags: new Set(),    // 見直しフラグをつけた問題ID
  startTime: null,     // 試験開始時刻
  endTime: null,       // 試験終了時刻
  sessionId: null,     // セッションID（UUID v4簡易版）
};

// ============================================
// Utilities
// ============================================
function generateSessionId() {
  // crypto.randomUUID が使えない環境でも動くフォールバック
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

// ============================================
// DOM references (lazy init)
// ============================================
let DOM = {};

function initDOM() {
  DOM = {
    selectScreen: document.getElementById('select-screen'),
    quizScreen: document.getElementById('quiz-screen'),
    resultScreen: document.getElementById('result-screen'),
    examList: document.getElementById('exam-list'),
    // quiz
    progressText: document.getElementById('progress-text'),
    progressFill: document.getElementById('progress-fill'),
    qMeta: document.getElementById('q-meta'),
    qText: document.getElementById('q-text'),
    choices: document.getElementById('choices'),
    explanation: document.getElementById('explanation'),
    explText: document.getElementById('expl-text'),
    btnFlag: document.getElementById('btn-flag'),
    btnNext: document.getElementById('btn-next'),
    // result
    resultScroll: document.getElementById('result-scroll'),
  };
}

// ============================================
// Data loading
// ============================================
async function loadExamList() {
  try {
    const res = await fetch('data/exams.json');
    if (!res.ok) throw new Error('fetch failed');
    const data = await res.json();
    return data.exams || [];
  } catch {
    alert('模試一覧（exams.json）の読み込みに失敗しました。\nローカルサーバー経由で開いてください。');
    return [];
  }
}

async function loadExamQuestions(filePath) {
  try {
    const res = await fetch(filePath);
    if (!res.ok) throw new Error('fetch failed');
    const data = await res.json();
    return data;
  } catch {
    alert('問題データの読み込みに失敗しました。\nローカルサーバー経由で開くか、ファイルパスを確認してください。');
    return null;
  }
}

// ============================================
// Screen management
// ============================================
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(`${name}-screen`).classList.add('active');
  window.scrollTo(0, 0);
}

// ============================================
// Render exam list (select screen)
// ============================================
function renderExamList() {
  const difficultyLabel = {
    'standard': '★★☆',
    'standard-hard': '★★★',
    'hard': '★★★',
  };

  DOM.examList.innerHTML = state.examList.map(exam => {
    const stars = difficultyLabel[exam.difficulty] || '★★☆';
    const tags = (exam.tags || []).map(t => `<span class="exam-tag">${t}</span>`).join('');
    return `
      <button class="exam-card" data-exam-id="${exam.exam_id}">
        <div class="exam-card-header">
          <h2 class="exam-card-title">${exam.title}</h2>
          <span class="exam-card-diff">${stars}</span>
        </div>
        <p class="exam-card-desc">${exam.description}</p>
        <div class="exam-card-footer">
          <span class="exam-card-info">${exam.question_count}問 / 100点満点</span>
          <span class="exam-card-ver">v${exam.version}</span>
        </div>
        ${tags ? `<div class="exam-card-tags">${tags}</div>` : ''}
      </button>
    `;
  }).join('');
}

// ============================================
// Select exam & start
// ============================================
async function selectExam(examId) {
  const meta = state.examList.find(e => e.exam_id === examId);
  if (!meta) return;
  state.examMeta = meta;

  const examData = await loadExamQuestions(meta.file);
  if (!examData || !examData.questions || !examData.questions.length) return;

  state.questions = examData.questions;
  state.currentIndex = 0;
  state.answers = {};
  state.flags = new Set();
  state.startTime = new Date();
  state.endTime = null;
  state.sessionId = generateSessionId();

  showScreen('quiz');
  renderQuestion();
}

// ============================================
// Render question
// ============================================
function renderQuestion() {
  const q = state.questions[state.currentIndex];
  const total = state.questions.length;
  const num = state.currentIndex + 1;

  // Progress
  DOM.progressText.textContent = `${num} / ${total}`;
  DOM.progressFill.style.width = `${(num / total) * 100}%`;

  // Meta badges
  DOM.qMeta.innerHTML = `
    <span class="badge">問${q.display_no}</span>
    <span class="badge">${q.unit}</span>
    <span class="badge">${q.type}</span>
    ${q.trap_point ? `<span class="badge" style="color:var(--flag);background:rgba(251,191,36,0.1)">⚠ TRAP</span>` : ''}
  `;

  // Question text
  DOM.qText.textContent = q.question;

  // Choices
  const answered = state.answers[q.question_id] !== undefined;
  DOM.choices.innerHTML = q.choices.map((c, i) => {
    const idx = i + 1;
    let cls = 'choice-btn';
    if (answered) {
      cls += ' disabled';
      if (idx === q.answer) cls += ' correct';
      if (idx === state.answers[q.question_id] && idx !== q.answer) cls += ' wrong';
    }
    return `<button class="${cls}" data-idx="${idx}">
      <span class="choice-num">${idx}</span>
      <span>${c}</span>
    </button>`;
  }).join('');

  // Explanation
  if (answered) {
    DOM.explText.textContent = q.explanation;
    DOM.explanation.classList.add('show');
  } else {
    DOM.explanation.classList.remove('show');
  }

  // Flag button
  DOM.btnFlag.classList.toggle('flagged', state.flags.has(q.question_id));
  DOM.btnFlag.textContent = state.flags.has(q.question_id) ? '★ 見直し済' : '☆ 見直し';

  // Next button
  if (num >= total && answered) {
    DOM.btnNext.textContent = '結果を見る →';
  } else {
    DOM.btnNext.textContent = '次へ →';
  }
  DOM.btnNext.disabled = !answered;
}

// ============================================
// Handle choice click
// ============================================
function handleChoice(e) {
  const btn = e.target.closest('.choice-btn');
  if (!btn || btn.classList.contains('disabled')) return;
  const q = state.questions[state.currentIndex];
  const idx = parseInt(btn.dataset.idx);
  state.answers[q.question_id] = idx;
  renderQuestion();
}

// ============================================
// Navigation
// ============================================
function handleNext() {
  if (state.currentIndex < state.questions.length - 1) {
    state.currentIndex++;
    renderQuestion();
    window.scrollTo(0, 0);
  } else {
    finishExam();
  }
}

function handlePrev() {
  if (state.currentIndex > 0) {
    state.currentIndex--;
    renderQuestion();
    window.scrollTo(0, 0);
  }
}

function toggleFlag() {
  const q = state.questions[state.currentIndex];
  if (state.flags.has(q.question_id)) {
    state.flags.delete(q.question_id);
  } else {
    state.flags.add(q.question_id);
  }
  renderQuestion();
}

// ============================================
// Scoring
// ============================================
function calculateResults() {
  const qs = state.questions;
  let knowledgeCorrect = 0, knowledgeTotal = 0;
  let judgementCorrect = 0, judgementTotal = 0;
  let calcCorrect = 0, calcTotal = 0;
  let totalScore = 0;
  const unitStats = {};
  let trapMiss = 0;
  const trapMissDetails = [];

  qs.forEach(q => {
    const isCorrect = state.answers[q.question_id] === q.answer;
    const points = q.type === 'calculation' ? 6 : 2;
    if (isCorrect) totalScore += points;

    // Type stats
    if (q.type === 'knowledge') { knowledgeTotal++; if (isCorrect) knowledgeCorrect++; }
    else if (q.type === 'judgement') { judgementTotal++; if (isCorrect) judgementCorrect++; }
    else if (q.type === 'calculation') { calcTotal++; if (isCorrect) calcCorrect++; }

    // Unit stats
    if (!unitStats[q.unit]) unitStats[q.unit] = { correct: 0, total: 0 };
    unitStats[q.unit].total++;
    if (isCorrect) unitStats[q.unit].correct++;

    // Trap miss
    if (q.trap_point && !isCorrect) {
      trapMiss++;
      trapMissDetails.push({ id: q.question_id, trap: q.trap_point });
    }
  });

  const totalCorrect = knowledgeCorrect + judgementCorrect + calcCorrect;
  return {
    totalScore,
    totalCorrect,
    totalQuestions: qs.length,
    passed: totalScore >= (state.examMeta?.pass_score || 70),
    knowledge: { correct: knowledgeCorrect, total: knowledgeTotal },
    judgement: { correct: judgementCorrect, total: judgementTotal },
    calculation: { correct: calcCorrect, total: calcTotal },
    unitStats,
    trapMiss,
    trapMissDetails,
    flagged: [...state.flags],
    duration: state.endTime - state.startTime,
  };
}

// ============================================
// Finish & Render results
// ============================================
function finishExam() {
  state.endTime = new Date();
  const r = calculateResults();
  showScreen('result');
  renderResults(r);
  saveToLocal(r);
}

function renderResults(r) {
  const passScore = state.examMeta?.pass_score || 70;
  const pct = r.totalScore / 100;
  const circ = 2 * Math.PI * 58; // radius=58
  const passClass = r.passed ? 'pass' : 'fail';
  const mins = Math.floor(r.duration / 60000);
  const secs = Math.floor((r.duration % 60000) / 1000);
  const examTitle = state.examMeta?.title || '模擬試験';

  let html = `
    <div class="result-header">
      <h2>${examTitle} — 結果</h2>
      <div class="score-ring ${passClass}">
        <svg viewBox="0 0 128 128">
          <circle class="bg" cx="64" cy="64" r="58"/>
          <circle class="fg" cx="64" cy="64" r="58"
            stroke-dasharray="${circ}"
            stroke-dashoffset="${circ * (1 - pct)}"/>
        </svg>
        <div class="score-value">
          <span class="num">${r.totalScore}</span>
          <span class="label">/ 100点</span>
        </div>
      </div>
      <span class="pass-badge ${passClass}">${r.passed ? '✓ 合格ライン達成' : '✗ 合格ライン未達'}</span>
      <p style="color:var(--text-sub);font-size:0.82rem;">${r.totalCorrect}問正解 / ${r.totalQuestions}問　｜　所要${mins}分${secs}秒</p>
    </div>

    <!-- 形式別 -->
    <div class="stats-section">
      <h3>📊 問題形式別</h3>
      ${renderStatRow('知識 (knowledge)', r.knowledge)}
      ${renderStatRow('判定 (judgement)', r.judgement)}
      ${renderStatRow('計算 (calculation)', r.calculation)}
    </div>

    <!-- 単元別 -->
    <div class="stats-section">
      <h3>📚 単元別正答率</h3>
      ${Object.entries(r.unitStats)
      .sort((a, b) => (a[1].correct / a[1].total) - (b[1].correct / b[1].total))
      .map(([unit, s]) => renderStatRow(unit.replace(/^\d+_/, ''), s))
      .join('')}
    </div>

    <!-- Trap -->
    <div class="stats-section">
      <h3>⚠ Trap Pointミス（${r.trapMiss}件）</h3>
      ${r.trapMissDetails.length
      ? r.trapMissDetails.map(t => `<div class="stat-row"><span>問${t.id}</span><span style="color:var(--flag);font-size:0.82rem">${t.trap}</span></div>`).join('')
      : '<p style="color:var(--text-sub);font-size:0.88rem">ひっかけ問題のミスはありません 🎉</p>'}
    </div>

    <!-- Flags -->
    <div class="stats-section">
      <h3>★ 見直しフラグ（${r.flagged.length}件）</h3>
      ${r.flagged.length
      ? `<ul class="flag-list">${r.flagged.map(id => {
        const q = state.questions.find(x => x.question_id === id);
        const correct = state.answers[id] === q.answer;
        return `<li><span class="flag-icon">★</span> ${q.question_id}（${correct ? '○' : '✗'}）— ${q.unit.replace(/^\d+_/, '')}</li>`;
      }).join('')}</ul>`
      : '<p style="color:var(--text-sub);font-size:0.88rem">見直しフラグはありません</p>'}
    </div>

    <!-- Actions -->
    <div class="result-actions">
      <button class="btn btn-primary" onclick="exportJSON()">📥 JSONエクスポート</button>
      <button class="btn btn-ghost" onclick="backToSelect()">📋 模試選択に戻る</button>
    </div>
  `;

  DOM.resultScroll.innerHTML = html;
}

function renderStatRow(label, s) {
  const pct = s.total ? Math.round((s.correct / s.total) * 100) : 0;
  return `<div class="stat-row">
    <span>${label}</span>
    <span class="stat-value">
      ${s.correct}/${s.total}
      <span class="stat-bar"><span class="stat-bar-fill" style="width:${pct}%;background:${pct >= 70 ? 'var(--correct)' : pct >= 50 ? 'var(--flag)' : 'var(--wrong)'}"></span></span>
    </span>
  </div>`;
}

// ============================================
// Back to select
// ============================================
function backToSelect() {
  showScreen('select');
}

// ============================================
// LocalStorage save / load
// ============================================
function saveToLocal(r) {
  const key = `exam_result_${state.examMeta?.exam_id || 'unknown'}_${Date.now()}`;
  const data = {
    session_id: state.sessionId,
    exam_id: state.examMeta?.exam_id,
    exam_version: state.examMeta?.version,
    date: new Date().toISOString(),
    score: r.totalScore,
    correct_count: r.totalCorrect,
    passed: r.passed,
    answers: state.questions.map(q => ({
      question_id: q.question_id,
      display_no: q.display_no,
      chosen: state.answers[q.question_id] || null,
      correct: q.answer,
      is_correct: state.answers[q.question_id] === q.answer,
    })),
    flags: [...state.flags],
  };
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn('LocalStorage save failed:', e);
  }
}

// ============================================
// JSON export
// ============================================
function exportJSON() {
  const r = calculateResults();
  const data = {
    session_id: state.sessionId,
    exam_id: state.examMeta?.exam_id,
    exam_version: state.examMeta?.version,
    date: new Date().toISOString(),
    score: r.totalScore,
    correct_count: r.totalCorrect,
    passed: r.passed,
    totalQuestions: r.totalQuestions,
    durationMs: r.duration,
    answers: state.questions.map(q => ({
      question_id: q.question_id,
      display_no: q.display_no,
      unit: q.unit,
      type: q.type,
      chosen: state.answers[q.question_id] || null,
      correct: q.answer,
      is_correct: state.answers[q.question_id] === q.answer,
      flagged: state.flags.has(q.question_id),
      trap_point: q.trap_point,
    })),
    typeStats: {
      knowledge: r.knowledge,
      judgement: r.judgement,
      calculation: r.calculation,
    },
    unitStats: r.unitStats,
    trapMissDetails: r.trapMissDetails,
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `exam_${state.examMeta?.exam_id || 'unknown'}_result_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================
// Init
// ============================================
document.addEventListener('DOMContentLoaded', async () => {
  initDOM();

  // 模試一覧を読み込んで描画
  state.examList = await loadExamList();
  renderExamList();

  // Event listeners
  DOM.examList.addEventListener('click', e => {
    const card = e.target.closest('.exam-card');
    if (card) selectExam(card.dataset.examId);
  });
  DOM.choices.addEventListener('click', handleChoice);
  DOM.btnNext.addEventListener('click', handleNext);
  document.getElementById('btn-prev').addEventListener('click', handlePrev);
  DOM.btnFlag.addEventListener('click', toggleFlag);
});
