/**
 * 給与検定 模擬試験 & 短問演習アプリ
 * mock（フル模試 40問）と drill（短問演習 5〜8問）の2モード対応
 * drill は generated（question_bank 抽出型）と fixed（固定バリアント）の2方式
 */

// ============================================
// State
// ============================================
const state = {
  mode: null,          // 'mock' | 'drill'
  examList: [],        // exams.json
  drillFamilies: [],   // drills.json → families
  questionBank: [],    // question_bank.json → questions
  examMeta: null,      // 選択中の模試/drill メタデータ
  familyMeta: null,    // 選択中の family
  questions: [],
  currentIndex: 0,
  answers: {},
  flags: new Set(),
  startTime: null,
  endTime: null,
  sessionId: null,
};

// ============================================
// Utilities
// ============================================
function generateSessionId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ============================================
// Repeat Policy — localStorage history
// ============================================
function getHistory(familyId) {
  try {
    const raw = localStorage.getItem(`drill_history_${familyId}`);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function saveHistory(familyId, questionIds, maxHistory) {
  try {
    let history = getHistory(familyId);
    // Each entry = { session, ids }
    history.push({ ts: Date.now(), ids: questionIds });
    // Trim oldest if over max
    const maxEntries = Math.ceil(maxHistory / 5); // rough entries limit
    if (history.length > maxEntries) history = history.slice(-maxEntries);
    localStorage.setItem(`drill_history_${familyId}`, JSON.stringify(history));
  } catch (e) { console.warn('History save failed:', e); }
}

function getRecentIds(familyId, cooldownSessions) {
  const history = getHistory(familyId);
  const recent = history.slice(-cooldownSessions);
  const ids = new Set();
  recent.forEach(entry => entry.ids.forEach(id => ids.add(id)));
  return ids;
}

// ============================================
// Question Selection — generated drill
// ============================================
function selectQuestions(family) {
  const rules = family.selection_rules;
  const count = family.question_count;
  const policy = family.repeat_policy || { cooldown_sessions: 2, max_history: 20 };

  // Filter pool from question bank
  let pool = state.questionBank.filter(q => {
    if (rules.trap_only && !q.trap_point) return false;
    if (rules.units && !rules.units.includes(q.unit)) return false;
    if (rules.types && !rules.types.includes(q.type)) return false;
    return true;
  });

  if (pool.length === 0) return [];

  // Get recently used IDs
  const recentIds = getRecentIds(family.family_id, policy.cooldown_sessions);

  // Split into fresh and recent
  const fresh = pool.filter(q => !recentIds.has(q.question_id));
  const recent = pool.filter(q => recentIds.has(q.question_id));

  // Pick from fresh first, fill with recent if needed
  let selected;
  if (fresh.length >= count) {
    selected = shuffle(fresh).slice(0, count);
  } else {
    selected = [...shuffle(fresh), ...shuffle(recent).slice(0, count - fresh.length)];
  }

  // Save to history
  saveHistory(family.family_id, selected.map(q => q.question_id), policy.max_history);

  // Format as drill questions with display_no
  return selected.map((q, i) => ({
    question_id: q.question_id,
    display_no: i + 1,
    unit: q.unit,
    type: q.type,
    trap_point: q.trap_point,
    difficulty: q.difficulty,
    question: q.question,
    choices: q.choices,
    answer: q.answer,
    explanation: q.explanation,
  }));
}

// ============================================
// DOM references
// ============================================
let DOM = {};

function initDOM() {
  DOM = {
    modeScreen: document.getElementById('mode-screen'),
    selectScreen: document.getElementById('select-screen'),
    quizScreen: document.getElementById('quiz-screen'),
    resultScreen: document.getElementById('result-screen'),
    selectTitle: document.getElementById('select-title'),
    selectSub: document.getElementById('select-sub'),
    examList: document.getElementById('exam-list'),
    progressText: document.getElementById('progress-text'),
    progressFill: document.getElementById('progress-fill'),
    qMeta: document.getElementById('q-meta'),
    qText: document.getElementById('q-text'),
    choices: document.getElementById('choices'),
    explanation: document.getElementById('explanation'),
    explText: document.getElementById('expl-text'),
    btnFlag: document.getElementById('btn-flag'),
    btnNext: document.getElementById('btn-next'),
    resultScroll: document.getElementById('result-scroll'),
  };
}

// ============================================
// Data loading
// ============================================
async function loadJSON(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('fetch failed');
    return await res.json();
  } catch {
    console.error('Failed to load:', url);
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
// Mode selection
// ============================================
async function selectMode(mode) {
  state.mode = mode;

  if (mode === 'mock') {
    const data = await loadJSON('data/exams.json');
    state.examList = data?.exams || [];
    DOM.selectTitle.textContent = '📋 フル模試';
    DOM.selectSub.textContent = '40問 / 100点満点の本番同等演習';
    renderExamList(state.examList);
  } else {
    const drillData = await loadJSON('data/drills.json');
    state.drillFamilies = drillData?.families || [];
    // Load question bank for generated drills
    if (!state.questionBank.length) {
      const bankPath = drillData?.question_bank_path || 'data/bank/question_bank.json';
      const bankData = await loadJSON(bankPath);
      state.questionBank = bankData?.questions || [];
    }
    DOM.selectTitle.textContent = '⚡ 短問演習';
    DOM.selectSub.textContent = '毎回違う問題セットで集中ドリル';
    renderDrillFamilyList();
  }

  showScreen('select');
}

// ============================================
// Render exam list (mock)
// ============================================
function renderExamList(list) {
  const diffLabel = { 'standard': '★★☆', 'standard-hard': '★★★', 'hard': '★★★' };
  DOM.examList.innerHTML = list.map(exam => {
    const stars = diffLabel[exam.difficulty] || '★★☆';
    const tags = (exam.tags || []).map(t => `<span class="exam-tag">${t}</span>`).join('');
    return `
      <button class="exam-card" data-id="${exam.exam_id}" data-action="start-mock">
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
      </button>`;
  }).join('');
}

// ============================================
// Render drill family list
// ============================================
function renderDrillFamilyList() {
  DOM.examList.innerHTML = state.drillFamilies.map(fam => {
    const isGenerated = fam.mode === 'generated';
    const modeLabel = isGenerated ? '毎回抽出' : `固定${fam.fixed_variants?.length || 0}本`;
    const modeBadge = isGenerated
      ? `<span class="mode-badge generated">🔄 ${modeLabel}</span>`
      : `<span class="mode-badge fixed">📌 ${modeLabel}</span>`;

    if (isGenerated) {
      // Generated: single start button
      return `
        <button class="exam-card drill-card" data-family="${fam.family_id}" data-action="start-generated">
          <div class="exam-card-header">
            <h2 class="exam-card-title">${fam.icon} ${fam.title}</h2>
            ${modeBadge}
          </div>
          <p class="exam-card-desc">${fam.description}</p>
          <div class="exam-card-footer">
            <span class="exam-card-info">${fam.question_count}問 / プール${fam.pool_size}問</span>
          </div>
        </button>`;
    } else {
      // Fixed: expandable variant list
      const variantBtns = (fam.fixed_variants || []).map(v => {
        return `<button class="variant-btn" data-file="${v.file}" data-family="${fam.family_id}" data-variant="${v.variant_no}" data-action="start-fixed">
          <span class="variant-no">#${v.variant_no}</span>
          <span class="variant-desc">${v.description}</span>
          <span class="variant-info">${fam.question_count}問</span>
        </button>`;
      }).join('');

      return `<div class="family-group">
        <button class="family-header" data-family="${fam.family_id}" data-action="toggle-family">
          <div class="exam-card-header">
            <h2 class="exam-card-title">${fam.icon} ${fam.title}</h2>
            ${modeBadge}
          </div>
          <p class="exam-card-desc">${fam.description}</p>
        </button>
        <div class="variant-list collapsed" id="variants-${fam.family_id}">
          ${variantBtns}
        </div>
      </div>`;
    }
  }).join('');
}

function toggleFamily(familyId) {
  const el = document.getElementById(`variants-${familyId}`);
  if (el) el.classList.toggle('collapsed');
}

// ============================================
// Start drill (generated)
// ============================================
async function startGeneratedDrill(familyId) {
  const family = state.drillFamilies.find(f => f.family_id === familyId);
  if (!family) return;

  const questions = selectQuestions(family);
  if (!questions.length) {
    alert('問題プールから抽出できませんでした。');
    return;
  }

  state.familyMeta = family;
  state.examMeta = {
    drill_id: `${familyId}_${Date.now()}`,
    family_id: familyId,
    title: family.title,
    version: '3.0.0',
    question_count: questions.length,
    mode: 'generated',
  };
  state.questions = questions;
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
// Start drill (fixed variant)
// ============================================
async function startFixedDrill(familyId, filePath, variantNo) {
  const family = state.drillFamilies.find(f => f.family_id === familyId);
  if (!family) return;

  const data = await loadJSON(filePath);
  if (!data?.questions?.length) {
    alert('問題データの読み込みに失敗しました。');
    return;
  }

  state.familyMeta = family;
  state.examMeta = {
    drill_id: data.drill_id || `${familyId}_v${variantNo}`,
    family_id: familyId,
    variant_no: parseInt(variantNo),
    title: `${family.title} #${variantNo}`,
    version: data.version || '1.0.0',
    question_count: data.questions.length,
    mode: 'fixed',
  };
  state.questions = data.questions;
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
// Start mock exam
// ============================================
async function startMockExam(examId) {
  const meta = state.examList.find(e => e.exam_id === examId);
  if (!meta) return;

  const data = await loadJSON(meta.file);
  if (!data?.questions?.length) {
    alert('問題データの読み込みに失敗しました。');
    return;
  }

  state.examMeta = meta;
  state.familyMeta = null;
  state.questions = data.questions;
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

  DOM.progressText.textContent = `${num} / ${total}`;
  DOM.progressFill.style.width = `${(num / total) * 100}%`;

  DOM.qMeta.innerHTML = `
    <span class="badge">問${q.display_no}</span>
    <span class="badge">${q.unit}</span>
    <span class="badge">${q.type}</span>
    ${q.trap_point ? `<span class="badge" style="color:var(--flag);background:rgba(251,191,36,0.1)">⚠ TRAP</span>` : ''}
  `;

  DOM.qText.textContent = q.question;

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

  if (answered) {
    DOM.explText.textContent = q.explanation;
    DOM.explanation.classList.add('show');
  } else {
    DOM.explanation.classList.remove('show');
  }

  DOM.btnFlag.classList.toggle('flagged', state.flags.has(q.question_id));
  DOM.btnFlag.textContent = state.flags.has(q.question_id) ? '★ 見直し済' : '☆ 見直し';

  DOM.btnNext.textContent = (num >= total && answered) ? '結果を見る →' : '次へ →';
  DOM.btnNext.disabled = !answered;
}

// ============================================
// Handlers
// ============================================
function handleChoice(e) {
  const btn = e.target.closest('.choice-btn');
  if (!btn || btn.classList.contains('disabled')) return;
  const q = state.questions[state.currentIndex];
  state.answers[q.question_id] = parseInt(btn.dataset.idx);
  renderQuestion();
}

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
  if (state.flags.has(q.question_id)) state.flags.delete(q.question_id);
  else state.flags.add(q.question_id);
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
    const points = state.mode === 'mock'
      ? (q.type === 'calculation' ? 6 : 2) : 1;
    if (isCorrect) totalScore += points;

    if (q.type === 'knowledge') { knowledgeTotal++; if (isCorrect) knowledgeCorrect++; }
    else if (q.type === 'judgement') { judgementTotal++; if (isCorrect) judgementCorrect++; }
    else if (q.type === 'calculation') { calcTotal++; if (isCorrect) calcCorrect++; }

    if (!unitStats[q.unit]) unitStats[q.unit] = { correct: 0, total: 0 };
    unitStats[q.unit].total++;
    if (isCorrect) unitStats[q.unit].correct++;

    if (q.trap_point && !isCorrect) {
      trapMiss++;
      trapMissDetails.push({ id: q.question_id, trap: q.trap_point });
    }
  });

  return {
    totalScore,
    totalCorrect: knowledgeCorrect + judgementCorrect + calcCorrect,
    totalQuestions: qs.length,
    passed: state.mode === 'mock' ? totalScore >= 70 : null,
    knowledge: { correct: knowledgeCorrect, total: knowledgeTotal },
    judgement: { correct: judgementCorrect, total: judgementTotal },
    calculation: { correct: calcCorrect, total: calcTotal },
    unitStats, trapMiss, trapMissDetails,
    flagged: [...state.flags],
    duration: state.endTime - state.startTime,
  };
}

// ============================================
// Finish & Results
// ============================================
function finishExam() {
  state.endTime = new Date();
  const r = calculateResults();
  showScreen('result');
  if (state.mode === 'mock') renderMockResults(r);
  else renderDrillResults(r);
  saveToLocal(r);
}

// ---------- Mock results ----------
function renderMockResults(r) {
  const pct = r.totalScore / 100;
  const circ = 2 * Math.PI * 58;
  const passClass = r.passed ? 'pass' : 'fail';
  const mins = Math.floor(r.duration / 60000);
  const secs = Math.floor((r.duration % 60000) / 1000);
  const title = state.examMeta?.title || '模擬試験';

  let html = `
    <div class="result-header">
      <h2>${title} — 結果</h2>
      <div class="score-ring ${passClass}">
        <svg viewBox="0 0 128 128">
          <circle class="bg" cx="64" cy="64" r="58"/>
          <circle class="fg" cx="64" cy="64" r="58"
            stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - pct)}"/>
        </svg>
        <div class="score-value">
          <span class="num">${r.totalScore}</span>
          <span class="label">/ 100点</span>
        </div>
      </div>
      <span class="pass-badge ${passClass}">${r.passed ? '✓ 合格ライン達成' : '✗ 合格ライン未達'}</span>
      <p style="color:var(--text-sub);font-size:0.82rem;">${r.totalCorrect}問正解 / ${r.totalQuestions}問　｜　所要${mins}分${secs}秒</p>
    </div>
    <div class="stats-section"><h3>📊 問題形式別</h3>
      ${renderStatRow('知識 (knowledge)', r.knowledge)}
      ${renderStatRow('判定 (judgement)', r.judgement)}
      ${renderStatRow('計算 (calculation)', r.calculation)}
    </div>
    <div class="stats-section"><h3>📚 単元別正答率</h3>
      ${Object.entries(r.unitStats).sort((a, b) => (a[1].correct / a[1].total) - (b[1].correct / b[1].total)).map(([u, s]) => renderStatRow(u.replace(/^\d+_/, ''), s)).join('')}
    </div>
    <div class="stats-section"><h3>⚠ Trap Pointミス（${r.trapMiss}件）</h3>
      ${r.trapMissDetails.length ? r.trapMissDetails.map(t => `<div class="stat-row"><span>問${t.id}</span><span style="color:var(--flag);font-size:0.82rem">${t.trap}</span></div>`).join('') : '<p style="color:var(--text-sub);font-size:0.88rem">ひっかけ問題のミスはありません 🎉</p>'}
    </div>
    <div class="stats-section"><h3>★ 見直しフラグ（${r.flagged.length}件）</h3>
      ${r.flagged.length ? `<ul class="flag-list">${r.flagged.map(id => { const q = state.questions.find(x => x.question_id === id); const c = state.answers[id] === q.answer; return `<li><span class="flag-icon">★</span> ${q.question_id}（${c ? '○' : '✗'}）— ${q.unit.replace(/^\d+_/, '')}</li>`; }).join('')}</ul>` : '<p style="color:var(--text-sub);font-size:0.88rem">見直しフラグはありません</p>'}
    </div>
    <div class="result-actions">
      <button class="btn btn-primary" onclick="exportJSON()">📥 JSONエクスポート</button>
      <button class="btn btn-ghost" onclick="backToMode()">🏠 モード選択に戻る</button>
    </div>`;

  DOM.resultScroll.innerHTML = html;
}

// ---------- Drill results ----------
function renderDrillResults(r) {
  const title = state.examMeta?.title || '短問演習';
  const familyTitle = state.familyMeta?.title || '';
  const correct = r.totalCorrect;
  const total = r.totalQuestions;
  const pct = Math.round((correct / total) * 100);
  const mins = Math.floor(r.duration / 60000);
  const secs = Math.floor((r.duration % 60000) / 1000);
  const circ = 2 * Math.PI * 58;
  const ringClass = pct >= 80 ? 'pass' : 'fail';

  const isGenerated = state.examMeta?.mode === 'generated';

  // Next family recommendation
  const nextFamilyId = state.familyMeta?.recommend_next;
  const nextFamily = nextFamilyId ? state.drillFamilies.find(f => f.family_id === nextFamilyId) : null;
  const reviewFiles = state.familyMeta?.review_files || [];
  const unitMisses = Object.entries(r.unitStats).filter(([, s]) => s.correct < s.total)
    .sort((a, b) => (a[1].correct / a[1].total) - (b[1].correct / b[1].total));
  const typeMisses = [
    { label: '知識', data: r.knowledge }, { label: '判定', data: r.judgement }, { label: '計算', data: r.calculation }
  ].filter(t => t.data.total > 0 && t.data.correct < t.data.total);

  let html = `
    <div class="result-header drill-result-header">
      <p style="color:var(--text-sub);font-size:0.78rem;margin-bottom:4px">${familyTitle}</p>
      <h2>⚡ ${title}</h2>
      <div class="score-ring ${ringClass}">
        <svg viewBox="0 0 128 128">
          <circle class="bg" cx="64" cy="64" r="58"/>
          <circle class="fg" cx="64" cy="64" r="58"
            stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - correct / total)}"/>
        </svg>
        <div class="score-value">
          <span class="num">${correct}<span style="font-size:1rem;font-weight:400">/${total}</span></span>
          <span class="label">${pct}%</span>
        </div>
      </div>
      <p style="color:var(--text-sub);font-size:0.82rem;">所要 ${mins}分${secs}秒</p>
    </div>`;

  if (unitMisses.length) {
    html += `<div class="stats-section"><h3>📚 単元別ミス</h3>
      ${unitMisses.map(([u, s]) => renderStatRow(u.replace(/^\d+_/, ''), s)).join('')}</div>`;
  }
  if (typeMisses.length) {
    html += `<div class="stats-section"><h3>📊 形式別ミス</h3>
      ${typeMisses.map(t => renderStatRow(t.label, t.data)).join('')}</div>`;
  }
  if (r.trapMissDetails.length) {
    html += `<div class="stats-section"><h3>⚠ ひっかけミス（${r.trapMiss}件）</h3>
      ${r.trapMissDetails.map(t => `<div class="stat-row"><span>${t.id}</span><span style="color:var(--flag);font-size:0.82rem">${t.trap}</span></div>`).join('')}</div>`;
  }
  if (correct === total) {
    html += `<div class="stats-section" style="text-align:center"><p style="font-size:1.1rem">🎉 全問正解！</p></div>`;
  }

  // Re-do same family (generated) or next family
  html += `<div class="stats-section"><h3>🔜 次のおすすめ</h3>`;
  if (isGenerated && state.familyMeta) {
    html += `<p style="color:var(--text-sub);font-size:0.78rem;margin-bottom:6px">同じテーマで別の問題セット</p>`;
    html += `<button class="exam-card drill-card" onclick="startGeneratedDrill('${state.familyMeta.family_id}')" style="margin:0 0 8px;border:1px solid var(--border)">
      <div class="exam-card-header"><h2 class="exam-card-title" style="font-size:0.95rem">🔄 ${familyTitle}（もう1回）</h2></div>
      <p class="exam-card-desc">次回は違う問題が優先的に出題されます</p>
    </button>`;
  }
  if (nextFamily) {
    html += `<p style="color:var(--text-sub);font-size:0.78rem;margin-bottom:6px">次のテーマへ</p>`;
    const nextAction = nextFamily.mode === 'generated'
      ? `onclick="startGeneratedDrill('${nextFamily.family_id}')"`
      : `onclick="selectMode('drill')"`;
    html += `<button class="exam-card drill-card" ${nextAction} style="margin:0;border:1px solid var(--border)">
      <div class="exam-card-header"><h2 class="exam-card-title" style="font-size:0.95rem">${nextFamily.icon} ${nextFamily.title}</h2></div>
      <p class="exam-card-desc">${nextFamily.description}</p>
    </button>`;
  }
  html += `</div>`;

  if (reviewFiles.length) {
    html += `<div class="stats-section"><h3>📂 復習すべきファイル</h3>
      <ul class="flag-list">${reviewFiles.map(f => `<li style="font-size:0.85rem;color:var(--text-sub)">${f}</li>`).join('')}</ul></div>`;
  }

  html += `<div class="result-actions">
    <button class="btn btn-primary" onclick="exportJSON()">📥 JSONエクスポート</button>
    <button class="btn btn-ghost" onclick="selectMode('drill')">⚡ ドリル一覧</button>
    <button class="btn btn-ghost" onclick="backToMode()">🏠 モード選択に戻る</button>
  </div>`;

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
// Navigation
// ============================================
function backToMode() { showScreen('mode'); }

// ============================================
// LocalStorage
// ============================================
function saveToLocal(r) {
  const isMock = state.mode === 'mock';
  const idVal = isMock ? state.examMeta?.exam_id : state.examMeta?.drill_id;
  const key = `${state.mode}_result_${state.examMeta?.family_id || idVal}_${Date.now()}`;

  const data = {
    mode: state.mode,
    session_id: state.sessionId,
    ...(isMock
      ? { exam_id: state.examMeta?.exam_id }
      : {
        family_id: state.examMeta?.family_id,
        drill_mode: state.examMeta?.mode, // 'generated' | 'fixed'
        ...(state.examMeta?.variant_no ? { variant_no: state.examMeta.variant_no } : {}),
        generated_at: state.examMeta?.mode === 'generated' ? state.startTime.toISOString() : undefined,
        question_ids: state.questions.map(q => q.question_id),
      }),
    started_at: state.startTime.toISOString(),
    completed_at: state.endTime.toISOString(),
    question_count: r.totalQuestions,
    score: r.totalScore,
    correct_count: r.totalCorrect,
    answers: state.questions.map(q => ({
      question_id: q.question_id,
      display_no: q.display_no,
      unit: q.unit,
      type: q.type,
      chosen: state.answers[q.question_id] || null,
      correct: q.answer,
      is_correct: state.answers[q.question_id] === q.answer,
    })),
    flags: [...state.flags],
  };
  try { localStorage.setItem(key, JSON.stringify(data)); }
  catch (e) { console.warn('LocalStorage save failed:', e); }
}

// ============================================
// JSON export
// ============================================
function exportJSON() {
  const r = calculateResults();
  const isMock = state.mode === 'mock';
  const data = {
    mode: state.mode,
    session_id: state.sessionId,
    ...(isMock
      ? { exam_id: state.examMeta?.exam_id, exam_version: state.examMeta?.version }
      : {
        family_id: state.examMeta?.family_id,
        drill_mode: state.examMeta?.mode,
        ...(state.examMeta?.variant_no ? { variant_no: state.examMeta.variant_no } : {}),
        generated_at: state.examMeta?.mode === 'generated' ? state.startTime.toISOString() : undefined,
        question_ids: state.questions.map(q => q.question_id),
      }),
    started_at: state.startTime.toISOString(),
    completed_at: state.endTime.toISOString(),
    question_count: r.totalQuestions,
    score: r.totalScore,
    correct_count: r.totalCorrect,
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
    typeStats: { knowledge: r.knowledge, judgement: r.judgement, calculation: r.calculation },
    unitStats: r.unitStats,
    trapMissDetails: r.trapMissDetails,
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const fname = state.examMeta?.family_id || state.examMeta?.exam_id || 'result';
  a.download = `${state.mode}_${fname}_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================
// Init
// ============================================
document.addEventListener('DOMContentLoaded', () => {
  initDOM();

  document.getElementById('btn-mode-mock').addEventListener('click', () => selectMode('mock'));
  document.getElementById('btn-mode-drill').addEventListener('click', () => selectMode('drill'));
  document.getElementById('btn-back-mode').addEventListener('click', backToMode);

  // Delegated clicks
  DOM.examList.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'start-mock') startMockExam(el.dataset.id);
    else if (action === 'start-generated') startGeneratedDrill(el.dataset.family);
    else if (action === 'toggle-family') toggleFamily(el.dataset.family);
    else if (action === 'start-fixed') startFixedDrill(el.dataset.family, el.dataset.file, el.dataset.variant);
  });

  DOM.choices.addEventListener('click', handleChoice);
  DOM.btnNext.addEventListener('click', handleNext);
  document.getElementById('btn-prev').addEventListener('click', handlePrev);
  DOM.btnFlag.addEventListener('click', toggleFlag);
});
