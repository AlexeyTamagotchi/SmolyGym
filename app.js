'use strict';

/* ========== Сховище ========== */
const STORE_KEY = 'gym.v1';
const defaults = () => ({ v: 1, custom: [], workouts: [], active: null, settings: { rest: 90, lastExport: null } });

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY));
    if (d && d.v === 1) {
      const base = defaults();
      return { ...base, ...d, settings: { ...base.settings, ...(d.settings || {}) } };
    }
  } catch (e) { /* ignore */ }
  return defaults();
}
let S = load();
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); }
  catch (e) { toast('Не вдалося зберегти: ' + e.message); }
}

/* ========== Утиліти ========== */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = v => { if (v === '' || v == null) return null; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const fmt = n => n == null ? '' : (Math.round(n * 100) / 100).toString().replace('.', ',');
const pad = n => String(n).padStart(2, '0');
const DAYS = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const MONTHS_NOM = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const fmtDate = ts => { const d = new Date(ts); return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const fmtDur = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `${m} хв` : `${Math.floor(m / 60)} год ${m % 60} хв`; };
const fmtClock = sec => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600); return (h ? h + ':' : '') + pad(Math.floor(sec / 60) % 60) + ':' + pad(sec % 60); };

function allEx() { return EXERCISES.concat(S.custom); }
function exById(id) { return allEx().find(e => e.id === id); }
function groupName(id) { return (GROUPS.find(g => g.id === id) || {}).name || id; }

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ========== Модальні вікна ========== */
function openSheet(html, { full = false } = {}) {
  const root = $('#sheet');
  root.innerHTML = `<div class="sheet-backdrop" data-act="close-sheet"></div><div class="sheet ${full ? 'full' : ''}">${html}</div>`;
  root.hidden = false;
  document.body.classList.add('noscroll');
  return root.querySelector('.sheet');
}
function closeSheet() {
  const root = $('#sheet');
  root.hidden = true; root.innerHTML = '';
  document.body.classList.remove('noscroll');
}
function ask(text, okLabel = 'Так', danger = false) {
  return new Promise(res => {
    const el = openSheet(`<div class="sheet-body"><p class="ask">${esc(text)}</p>
      <div class="row gap"><button class="btn ghost grow" data-r="0">Скасувати</button>
      <button class="btn grow ${danger ? 'danger' : 'primary'}" data-r="1">${esc(okLabel)}</button></div></div>`);
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      e.stopPropagation(); closeSheet(); res(b.dataset.r === '1');
    });
    $('.sheet-backdrop').addEventListener('click', () => res(false), { once: true });
  });
}

/* ========== Історія / статистика ========== */
function finishedSorted() { return S.workouts.slice().sort((a, b) => b.start - a.start); }

// Останні підходи цієї вправи у завершених тренуваннях
function lastSetsFor(exId) {
  for (const w of finishedSorted()) {
    const it = w.items.find(i => i.exId === exId);
    if (it && it.sets.length) return it.sets;
  }
  return null;
}
function setLabel(s, ex) {
  if (!s) return '—';
  const type = ex ? ex.type : 'w';
  if (type === 't') return s.t != null ? `${fmt(s.t)} ${ex.unit || 'с'}` : '—';
  if (type === 'bw') return (s.r != null ? `${s.r}` : '—') + (s.w ? ` (+${fmt(s.w)} кг)` : '');
  if (s.w == null && s.r == null) return '—';
  return `${fmt(s.w ?? 0)} × ${s.r ?? '—'}`;
}
const e1rm = (w, r) => (w && r) ? (r === 1 ? w : w * (1 + r / 30)) : 0;

function exHistory(exId) {
  const out = [];
  for (const w of S.workouts) for (const it of w.items) if (it.exId === exId && it.sets.length) out.push({ date: w.start, wid: w.id, sets: it.sets });
  return out.sort((a, b) => a.date - b.date);
}
function exStats(exId) {
  const ex = exById(exId); const hist = exHistory(exId);
  let maxW = 0, maxE = 0, maxR = 0, maxT = 0, bestVol = 0;
  for (const h of hist) {
    let vol = 0;
    for (const s of h.sets) {
      if (s.w > maxW && s.r) maxW = s.w;
      maxE = Math.max(maxE, e1rm(s.w, s.r));
      if (s.r > maxR) maxR = s.r;
      if (s.t > maxT) maxT = s.t;
      vol += (s.w || 0) * (s.r || 0);
    }
    bestVol = Math.max(bestVol, vol);
  }
  return { ex, hist, maxW, maxE, maxR, maxT, bestVol };
}
// Значення для графіка за одне тренування
function sessionMetric(ex, sets) {
  if (!ex || ex.type === 'w') return Math.max(0, ...sets.map(s => e1rm(s.w, s.r)));
  if (ex.type === 't') return Math.max(0, ...sets.map(s => s.t || 0));
  return Math.max(0, ...sets.map(s => s.r || 0));
}
function workoutVolume(w) {
  let v = 0; for (const it of w.items) for (const s of it.sets) v += (s.w || 0) * (s.r || 0); return v;
}
function recentExIds(limit = 12) {
  const seen = [];
  for (const w of finishedSorted()) for (const it of w.items) if (!seen.includes(it.exId)) seen.push(it.exId);
  return seen.filter(id => exById(id)).slice(0, limit);
}

/* ========== Таймер відпочинку ========== */
const timer = { end: null, total: 0, iv: null };
let audioCtx = null;
function unlockAudio() {
  if (audioCtx) return;
  try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; }
}
function beep() {
  if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
  if (!audioCtx) return;
  try {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    [0, 0.3, 0.6].forEach(dt => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
      const t0 = audioCtx.currentTime + dt;
      g.gain.setValueAtTime(0.25, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.2);
      o.start(t0); o.stop(t0 + 0.22);
    });
  } catch (e) { /* ignore */ }
}
function startRest(sec = S.settings.rest) {
  if (!sec) return;
  timer.total = sec; timer.end = Date.now() + sec * 1000;
  clearInterval(timer.iv); timer.iv = setInterval(tickRest, 250); tickRest();
}
function stopRest() { clearInterval(timer.iv); timer.end = null; $('#rest').hidden = true; }
function tickRest() {
  const el = $('#rest');
  if (!timer.end) { el.hidden = true; return; }
  const left = (timer.end - Date.now()) / 1000;
  if (left <= 0) { stopRest(); beep(); toast('Відпочинок завершено 💪'); return; }
  el.hidden = false;
  $('#rest-time').textContent = fmtClock(Math.ceil(left));
  $('#rest-bar').style.width = (100 * left / timer.total) + '%';
}

/* ========== Стан інтерфейсу ========== */
const ui = { tab: 'workout', q: '', group: 'all' };
let clockIv = null;

function setTab(tab) {
  ui.tab = tab;
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  render(); window.scrollTo(0, 0);
}

function render() {
  const main = $('#main');
  clearInterval(clockIv);
  if (ui.tab === 'workout') main.innerHTML = S.active ? viewActive() : viewStart();
  else if (ui.tab === 'history') main.innerHTML = viewHistory();
  else if (ui.tab === 'exercises') main.innerHTML = viewExercises();
  else if (ui.tab === 'settings') { main.innerHTML = viewSettings(); fillStorageInfo(); }
  if (ui.tab === 'workout' && S.active) {
    const upd = () => { const el = $('#wclock'); if (el) el.textContent = fmtClock((Date.now() - S.active.start) / 1000); };
    upd(); clockIv = setInterval(upd, 1000);
  }
}

/* ========== Екран: старт ========== */
function viewStart() {
  const last = finishedSorted()[0];
  const needBackup = S.workouts.length >= 3 && (!S.settings.lastExport || Date.now() - S.settings.lastExport > 14 * 864e5);
  const weekAgo = Date.now() - 7 * 864e5;
  const thisWeek = S.workouts.filter(w => w.start > weekAgo).length;
  return `
  <h1>Тренування</h1>
  ${needBackup ? `<div class="card warn">Давно не було резервної копії. <button class="link" data-act="goto-settings">Зробити зараз →</button></div>` : ''}
  <button class="btn primary big" data-act="start">▶ Почати тренування</button>
  ${last ? `<button class="btn ghost big" data-act="repeat" data-id="${last.id}">↻ Повторити останнє (${esc(fmtDate(last.start))})</button>` : ''}
  <div class="stats">
    <div class="stat"><b>${thisWeek}</b><span>за 7 днів</span></div>
    <div class="stat"><b>${S.workouts.length}</b><span>усього</span></div>
  </div>
  ${last ? `<h2>Останнє тренування</h2>${workoutCard(last)}` : `<p class="muted center">Тут з'явиться ваша історія. Натисніть «Почати тренування» і додайте вправи.</p>`}`;
}

/* ========== Екран: активне тренування ========== */
function viewActive() {
  const a = S.active;
  const cards = a.items.map((it, i) => exCard(it, i)).join('');
  return `
  <div class="active-head">
    <div><div class="muted small">${esc(fmtDate(a.start))}</div><div class="clock" id="wclock">00:00</div></div>
    <button class="btn primary" data-act="finish">Завершити</button>
  </div>
  ${cards || '<p class="muted center">Додайте першу вправу</p>'}
  <button class="btn ghost big" data-act="pick">＋ Додати вправу</button>
  <button class="btn danger-text" data-act="cancel">Скасувати тренування</button>`;
}

function exCard(it, i) {
  const ex = exById(it.exId) || { name: it.name || 'Видалена вправа', type: 'w' };
  const prev = lastSetsFor(it.exId);
  const t = ex.type;
  const cols = t === 't' ? `<span>${esc(ex.unit || 'с')}</span>` : t === 'bw' ? `<span>+кг</span><span>повт</span>` : `<span>кг</span><span>повт</span>`;
  const rows = it.sets.map((s, j) => {
    const p = prev && prev[j];
    const inputs = t === 't'
      ? `<input inputmode="decimal" data-f="t" data-i="${i}" data-s="${j}" value="${s.t != null ? fmt(s.t) : ''}" placeholder="${p && p.t != null ? fmt(p.t) : ''}">`
      : `<input inputmode="decimal" data-f="w" data-i="${i}" data-s="${j}" value="${s.w != null ? fmt(s.w) : ''}" placeholder="${p && p.w != null ? fmt(p.w) : (t === 'bw' ? '0' : '')}">
         <input inputmode="numeric" data-f="r" data-i="${i}" data-s="${j}" value="${s.r ?? ''}" placeholder="${p && p.r != null ? p.r : ''}">`;
    return `<div class="set-row ${s.done ? 'done' : ''} ${t === 't' ? 'one' : ''}">
      <span class="n">${j + 1}</span><span class="prev">${p ? esc(setLabel(p, ex)) : '—'}</span>${inputs}
      <button class="check" data-act="done" data-i="${i}" data-s="${j}" aria-label="Підхід виконано">✓</button></div>`;
  }).join('');
  return `<div class="card ex-card">
    <div class="ex-head">
      <button class="ex-name link" data-act="ex-info" data-id="${esc(it.exId)}">${esc(ex.name)}</button>
      <button class="icon" data-act="ex-menu" data-i="${i}" aria-label="Меню">⋯</button>
    </div>
    <div class="set-row head ${t === 't' ? 'one' : ''}"><span>#</span><span>Минулого разу</span>${cols}<span></span></div>
    ${rows}
    <div class="row gap"><button class="btn small ghost grow" data-act="add-set" data-i="${i}">＋ Підхід</button>
    <button class="btn small ghost" data-act="del-set" data-i="${i}" ${it.sets.length ? '' : 'disabled'}>− Підхід</button></div>
  </div>`;
}

function newWorkout(items = []) {
  S.active = { id: uid(), start: Date.now(), items };
  save(); ui.tab = 'workout'; setTab('workout');
}
function addExercises(ids) {
  for (const id of ids) {
    const ex = exById(id); if (!ex) continue;
    const prev = lastSetsFor(id);
    const n = prev ? prev.length : 3;
    S.active.items.push({ exId: id, name: ex.name, sets: Array.from({ length: n }, () => ({ done: false })) });
  }
  save(); render();
}

async function finishWorkout() {
  const a = S.active;
  const items = a.items.map(it => ({
    exId: it.exId, name: it.name,
    sets: it.sets.filter(s => s.done || s.r != null || s.t != null).map(s => {
      const o = {}; if (s.w != null) o.w = s.w; if (s.r != null) o.r = s.r; if (s.t != null) o.t = s.t; return o;
    }).filter(s => Object.keys(s).length),
  })).filter(it => it.sets.length);
  if (!items.length) {
    if (await ask('Немає жодного заповненого підходу. Скасувати тренування?', 'Скасувати', true)) { S.active = null; save(); stopRest(); render(); }
    return;
  }
  const notDone = a.items.reduce((n, it) => n + it.sets.filter(s => !s.done && (s.r != null || s.t != null)).length, 0);
  if (!await ask(notDone ? `Завершити тренування? (${notDone} заповнених підходів без ✓ теж буде збережено)` : 'Завершити тренування?', 'Завершити')) return;
  const w = { id: a.id, start: a.start, end: Date.now(), items };
  S.workouts.push(w); S.active = null; save(); stopRest();
  toast(`Збережено: ${items.length} впр., ${fmtDur(w.end - w.start)}`);
  render();
}

/* ========== Вибір вправ ========== */
function openPicker(onPick = addExercises, title = 'Додати вправи') {
  const sel = new Set();
  let q = '', group = 'all';
  const el = openSheet(`
    <div class="sheet-head"><b>${esc(title)}</b><button class="icon" data-act="close-sheet">✕</button></div>
    <div class="sheet-tools"><input type="search" id="pq" placeholder="Пошук вправи…" autocomplete="off">
    <div class="chips" id="pchips"></div></div>
    <div class="sheet-body scroll" id="plist"></div>
    <div class="sheet-foot"><button class="btn primary big" id="padd" disabled>Додати</button></div>`, { full: true });
  const chips = [{ id: 'all', name: 'Усі' }, { id: 'recent', name: 'Нещодавні' }, ...GROUPS, { id: 'custom', name: 'Власні' }];
  const drawChips = () => { $('#pchips').innerHTML = chips.map(c => `<button class="chip ${c.id === group ? 'on' : ''}" data-g="${c.id}">${esc(c.name)}</button>`).join(''); };
  const draw = () => {
    let list = allEx();
    if (group === 'recent') list = recentExIds(20).map(exById);
    else if (group === 'custom') list = S.custom.slice();
    else if (group !== 'all') list = list.filter(e => e.group === group);
    if (q) { const qq = q.toLowerCase(); list = list.filter(e => e.name.toLowerCase().includes(qq)); }
    $('#plist').innerHTML = list.length ? list.map(e => `<button class="ex-item ${sel.has(e.id) ? 'sel' : ''}" data-id="${esc(e.id)}">
      <span><b>${esc(e.name)}</b><small>${esc(groupName(e.group))} · ${esc(e.eq)}</small></span><i>${sel.has(e.id) ? '✓' : '＋'}</i></button>`).join('')
      : `<p class="muted center">Нічого не знайдено.<br><button class="link" data-act="new-custom">Створити власну вправу</button></p>`;
    const b = $('#padd'); b.disabled = !sel.size; b.textContent = sel.size ? `Додати (${sel.size})` : 'Додати';
  };
  drawChips(); draw();
  $('#pq').addEventListener('input', e => { q = e.target.value.trim(); draw(); });
  el.addEventListener('click', e => {
    const g = e.target.closest('[data-g]'); if (g) { group = g.dataset.g; drawChips(); draw(); return; }
    const it = e.target.closest('.ex-item'); if (it) { const id = it.dataset.id; sel.has(id) ? sel.delete(id) : sel.add(id); draw(); return; }
    if (e.target.closest('[data-act="new-custom"]')) { e.stopPropagation(); openCustomForm(q, id => { closeSheet(); onPick([id]); }); return; }
    if (e.target.id === 'padd') { const ids = [...sel]; closeSheet(); onPick(ids); }
  });
}

/* ========== Власна вправа ========== */
function openCustomForm(prefill = '', onDone) {
  const el = openSheet(`
    <div class="sheet-head"><b>Нова вправа</b><button class="icon" data-act="close-sheet">✕</button></div>
    <div class="sheet-body form">
      <label>Назва<input id="cname" value="${esc(prefill)}" maxlength="80"></label>
      <label>Група м'язів<select id="cgroup">${GROUPS.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select></label>
      <label>Обладнання<select id="ceq">${EQUIPMENT.map(e => `<option>${esc(e)}</option>`).join('')}</select></label>
      <label>Що записувати<select id="ctype">
        <option value="w">Вага × повтори</option><option value="bw">Повтори (власна вага + додаткова)</option>
        <option value="ts">Час у секундах</option><option value="tm">Час у хвилинах</option></select></label>
      <button class="btn primary big" id="csave">Зберегти</button>
    </div>`);
  el.querySelector('#csave').addEventListener('click', () => {
    const name = $('#cname').value.trim();
    if (!name) { toast('Вкажіть назву'); return; }
    const tv = $('#ctype').value;
    const ex = { id: 'c_' + uid(), name, group: $('#cgroup').value, eq: $('#ceq').value, type: tv.startsWith('t') ? 't' : tv, unit: tv === 'ts' ? 'с' : tv === 'tm' ? 'хв' : null, custom: true };
    S.custom.push(ex); save(); toast('Вправу створено');
    if (onDone) onDone(ex.id); else { closeSheet(); render(); }
  });
}

/* ========== Меню вправи в тренуванні ========== */
function openExMenu(i) {
  const n = S.active.items.length;
  const el = openSheet(`<div class="sheet-body menu">
    <button class="btn ghost" data-m="up" ${i === 0 ? 'disabled' : ''}>↑ Перемістити вище</button>
    <button class="btn ghost" data-m="down" ${i === n - 1 ? 'disabled' : ''}>↓ Перемістити нижче</button>
    <button class="btn ghost" data-m="replace">⇄ Замінити вправу</button>
    <button class="btn danger" data-m="del">Видалити вправу з тренування</button>
    <button class="btn ghost" data-act="close-sheet">Закрити</button></div>`);
  el.addEventListener('click', async e => {
    const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return;
    const items = S.active.items;
    if (m === 'up') [items[i - 1], items[i]] = [items[i], items[i - 1]];
    if (m === 'down') [items[i + 1], items[i]] = [items[i], items[i + 1]];
    if (m === 'del') { closeSheet(); if (!await ask('Видалити вправу з цього тренування?', 'Видалити', true)) return; items.splice(i, 1); }
    if (m === 'replace') {
      closeSheet();
      openPicker(ids => {
        const ex = exById(ids[0]); if (!ex) return;
        items[i] = { exId: ex.id, name: ex.name, sets: items[i].sets.map(() => ({ done: false })) };
        save(); render();
      }, 'Замінити на…');
      return;
    }
    save(); closeSheet(); render();
  });
}

/* ========== Історія ========== */
function workoutCard(w) {
  const names = w.items.map(it => esc((exById(it.exId) || it).name)).join(' · ');
  const vol = workoutVolume(w);
  return `<button class="card wcard" data-act="open-w" data-id="${w.id}">
    <div class="row between"><b>${esc(fmtDate(w.start))}</b><span class="muted small">${fmtDur(w.end - w.start)}</span></div>
    <div class="muted small">${w.items.length} впр. · ${w.items.reduce((n, it) => n + it.sets.length, 0)} підх.${vol ? ` · ${fmt(Math.round(vol))} кг тоннаж` : ''}</div>
    <div class="names">${names}</div></button>`;
}
function viewHistory() {
  const list = finishedSorted();
  if (!list.length) return `<h1>Історія</h1><p class="muted center">Ще немає завершених тренувань.</p>`;
  let html = '<h1>Історія</h1>', cur = '';
  for (const w of list) {
    const d = new Date(w.start); const key = `${MONTHS_NOM[d.getMonth()]} ${d.getFullYear()}`;
    if (key !== cur) { html += `<h2>${key}</h2>`; cur = key; }
    html += workoutCard(w);
  }
  return html;
}
function openWorkout(id) {
  const w = S.workouts.find(x => x.id === id); if (!w) return;
  const body = w.items.map(it => {
    const ex = exById(it.exId) || { name: it.name, type: 'w' };
    return `<div class="wd-ex"><button class="link" data-act="ex-info" data-id="${esc(it.exId)}"><b>${esc(ex.name)}</b></button>
      <div class="wd-sets">${it.sets.map((s, j) => `<span>${j + 1}. ${esc(setLabel(s, ex))}</span>`).join('')}</div></div>`;
  }).join('');
  const el = openSheet(`
    <div class="sheet-head"><b>${esc(fmtDate(w.start))}, ${new Date(w.start).getFullYear()}</b><button class="icon" data-act="close-sheet">✕</button></div>
    <div class="sheet-body scroll"><p class="muted small">${pad(new Date(w.start).getHours())}:${pad(new Date(w.start).getMinutes())} · ${fmtDur(w.end - w.start)}</p>${body}</div>
    <div class="sheet-foot row gap"><button class="btn danger" data-m="del">Видалити</button><button class="btn primary grow" data-m="repeat">↻ Повторити</button></div>`, { full: true });
  el.addEventListener('click', async e => {
    const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return;
    if (m === 'repeat') { closeSheet(); repeatWorkout(w.id); }
    if (m === 'del') {
      closeSheet();
      if (await ask('Видалити це тренування назавжди?', 'Видалити', true)) { S.workouts = S.workouts.filter(x => x.id !== id); save(); render(); toast('Видалено'); }
    }
  });
}
async function repeatWorkout(id) {
  if (S.active) { toast('Спершу завершіть поточне тренування'); return; }
  const w = S.workouts.find(x => x.id === id); if (!w) return;
  newWorkout(w.items.filter(it => exById(it.exId)).map(it => ({ exId: it.exId, name: it.name, sets: it.sets.map(() => ({ done: false })) })));
}

/* ========== Вправи (каталог) ========== */
function viewExercises() {
  let list = allEx();
  if (ui.group === 'custom') list = S.custom.slice();
  else if (ui.group !== 'all') list = list.filter(e => e.group === ui.group);
  if (ui.q) { const q = ui.q.toLowerCase(); list = list.filter(e => e.name.toLowerCase().includes(q)); }
  const counts = {}; for (const w of S.workouts) for (const it of w.items) counts[it.exId] = (counts[it.exId] || 0) + 1;
  const chips = [{ id: 'all', name: 'Усі' }, ...GROUPS, { id: 'custom', name: 'Власні' }];
  return `<h1>Вправи</h1>
  <input type="search" id="exq" placeholder="Пошук…" value="${esc(ui.q)}" autocomplete="off">
  <div class="chips">${chips.map(c => `<button class="chip ${c.id === ui.group ? 'on' : ''}" data-act="exg" data-g="${c.id}">${esc(c.name)}</button>`).join('')}</div>
  <button class="btn ghost" data-act="new-custom">＋ Власна вправа</button>
  <div id="exlist">${list.map(e => `<button class="ex-item" data-act="ex-info" data-id="${esc(e.id)}">
    <span><b>${esc(e.name)}</b><small>${esc(groupName(e.group))} · ${esc(e.eq)}${e.custom ? ' · власна' : ''}</small></span>${counts[e.id] ? `<i class="cnt">${counts[e.id]}</i>` : ''}</button>`).join('') || '<p class="muted center">Нічого не знайдено</p>'}</div>`;
}

function openExInfo(id) {
  const st = exStats(id); const ex = st.ex;
  if (!ex) { toast('Вправу видалено'); return; }
  const recs = ex.type === 'w'
    ? `<div class="stat"><b>${fmt(st.maxW) || '—'}</b><span>макс. вага, кг</span></div><div class="stat"><b>${st.maxE ? fmt(Math.round(st.maxE * 10) / 10) : '—'}</b><span>розрах. 1ПМ, кг</span></div><div class="stat"><b>${st.bestVol ? fmt(Math.round(st.bestVol)) : '—'}</b><span>макс. тоннаж</span></div>`
    : ex.type === 't' ? `<div class="stat"><b>${fmt(st.maxT) || '—'}</b><span>рекорд, ${esc(ex.unit || 'с')}</span></div>`
      : `<div class="stat"><b>${st.maxR || '—'}</b><span>макс. повторів</span></div>`;
  const metricName = ex.type === 'w' ? 'Розрахунковий 1ПМ (кг)' : ex.type === 't' ? `Найдовший підхід (${ex.unit || 'с'})` : 'Найбільше повторів';
  const hist = st.hist.slice().reverse().map(h => `<div class="wd-ex"><b>${esc(fmtDate(h.date))}, ${new Date(h.date).getFullYear()}</b>
    <div class="wd-sets">${h.sets.map((s, j) => `<span>${j + 1}. ${esc(setLabel(s, ex))}</span>`).join('')}</div></div>`).join('');
  const el = openSheet(`
    <div class="sheet-head"><b>${esc(ex.name)}</b><button class="icon" data-act="close-sheet">✕</button></div>
    <div class="sheet-body scroll">
      <p class="muted small">${esc(groupName(ex.group))} · ${esc(ex.eq)} · тренувань: ${st.hist.length}</p>
      <div class="stats">${recs}</div>
      ${st.hist.length >= 2 ? `<h3>${metricName}</h3><canvas id="chart" height="180"></canvas>` : st.hist.length ? '' : '<p class="muted">Ще немає записів з цією вправою.</p>'}
      ${hist ? `<h3>Історія</h3>${hist}` : ''}
      ${ex.custom ? `<button class="btn danger-text" data-m="del-custom">Видалити власну вправу</button>` : ''}
    </div>`, { full: true });
  if (st.hist.length >= 2) drawChart($('#chart'), st.hist.map(h => ({ x: h.date, y: sessionMetric(ex, h.sets) })));
  el.addEventListener('click', async e => {
    if (!e.target.closest('[data-m="del-custom"]')) return;
    closeSheet();
    if (await ask(`Видалити «${ex.name}»? Записи в історії залишаться.`, 'Видалити', true)) { S.custom = S.custom.filter(c => c.id !== ex.id); save(); render(); }
  });
}

function drawChart(cv, pts) {
  const dpr = window.devicePixelRatio || 1;
  const W = cv.clientWidth || 320, H = 180;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + 'px';
  const c = cv.getContext('2d'); c.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--accent').trim(), muted = css.getPropertyValue('--muted').trim(), line = css.getPropertyValue('--line').trim();
  const pl = 40, pr = 12, pt = 12, pb = 24;
  const ys = pts.map(p => p.y); let min = Math.min(...ys), max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const padY = (max - min) * 0.1; min -= padY; max += padY;
  const x0 = pts[0].x, x1 = pts[pts.length - 1].x || x0 + 1;
  const X = x => pl + (W - pl - pr) * ((x - x0) / Math.max(1, x1 - x0));
  const Y = y => pt + (H - pt - pb) * (1 - (y - min) / (max - min));
  c.font = '11px system-ui'; c.fillStyle = muted; c.strokeStyle = line; c.lineWidth = 1;
  for (let k = 0; k <= 3; k++) {
    const v = min + (max - min) * k / 3, y = Y(v);
    c.beginPath(); c.moveTo(pl, y); c.lineTo(W - pr, y); c.stroke();
    c.fillText(fmt(Math.round(v)), 4, y + 4);
  }
  const d0 = new Date(x0), d1 = new Date(x1);
  c.fillText(`${d0.getDate()}.${pad(d0.getMonth() + 1)}`, pl, H - 6);
  const lbl = `${d1.getDate()}.${pad(d1.getMonth() + 1)}`; c.fillText(lbl, W - pr - c.measureText(lbl).width, H - 6);
  c.strokeStyle = accent; c.lineWidth = 2.5; c.lineJoin = 'round'; c.beginPath();
  pts.forEach((p, k) => k ? c.lineTo(X(p.x), Y(p.y)) : c.moveTo(X(p.x), Y(p.y))); c.stroke();
  c.fillStyle = accent; pts.forEach(p => { c.beginPath(); c.arc(X(p.x), Y(p.y), 3.5, 0, 7); c.fill(); });
}

/* ========== Налаштування ========== */
function viewSettings() {
  const rests = [0, 30, 60, 90, 120, 150, 180, 240, 300];
  const le = S.settings.lastExport;
  return `<h1>Налаштування</h1>
  <div class="card form">
    <label>Таймер відпочинку після підходу
      <select id="rest">${rests.map(r => `<option value="${r}" ${r === S.settings.rest ? 'selected' : ''}>${r ? fmtClock(r) : 'вимкнено'}</option>`).join('')}</select></label>
  </div>
  <h2>Резервна копія</h2>
  <div class="card">
    <p class="small">Усі дані зберігаються лише в цьому браузері на цьому телефоні. Нікуди не надсилаються. Якщо очистити дані браузера або видалити застосунок, журнал зникне, тому час від часу робіть копію.</p>
    <p class="small muted">Остання копія: ${le ? esc(fmtDate(le)) + ', ' + new Date(le).getFullYear() : 'ще не було'}</p>
    <div class="row gap"><button class="btn primary grow" data-act="export">⬇ Експорт</button><button class="btn ghost grow" data-act="import">⬆ Імпорт</button></div>
    <input type="file" id="importfile" accept="application/json,.json" hidden>
  </div>
  <h2>Сховище</h2>
  <div class="card small" id="storinfo">…</div>
  <h2>Про застосунок</h2>
  <div class="card small muted">Журнал тренувань · v1.0<br>Працює офлайн. Щоб дані не стиралися на iPhone, встановіть застосунок на головний екран: Safari → «Поділитися» → «На початковий екран».</div>
  <button class="btn danger-text" data-act="wipe">Видалити всі дані</button>`;
}
async function fillStorageInfo() {
  const el = $('#storinfo'); if (!el) return;
  const bytes = (localStorage.getItem(STORE_KEY) || '').length * 2;
  let persisted = null;
  try { persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (e) { /* ignore */ }
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  el.innerHTML = `Тренувань: <b>${S.workouts.length}</b> · власних вправ: <b>${S.custom.length}</b> · обсяг: <b>${(bytes / 1024).toFixed(1)} КБ</b><br>
    Встановлено як застосунок: <b>${standalone ? 'так' : 'ні'}</b><br>
    Захист від автоочищення: <b>${persisted === null ? 'невідомо' : persisted ? 'увімкнено' : 'вимкнено'}</b>
    ${persisted === false ? '<br><button class="btn small ghost" data-act="persist">Попросити браузер не видаляти дані</button>' : ''}`;
}
async function doExport() {
  const data = JSON.stringify({ ...S, active: null, exportedAt: Date.now() }, null, 1);
  const d = new Date(); const name = `gym-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
  const file = new File([data], name, { type: 'application/json' });
  let ok = false;
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: name }); ok = true;
    }
  } catch (e) { if (e.name === 'AbortError') return; }
  if (!ok) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  S.settings.lastExport = Date.now(); save(); render(); toast('Копію створено');
}
async function doImport(file) {
  let d;
  try { d = JSON.parse(await file.text()); } catch (e) { toast('Файл пошкоджений або це не копія'); return; }
  if (!d || d.v !== 1 || !Array.isArray(d.workouts)) { toast('Це не резервна копія цього застосунку'); return; }
  const ids = new Set(S.workouts.map(w => w.id)); const newW = d.workouts.filter(w => !ids.has(w.id));
  const cids = new Set(S.custom.map(c => c.id)); const newC = (d.custom || []).filter(c => !cids.has(c.id));
  if (!await ask(`У файлі ${d.workouts.length} тренувань, з них нових: ${newW.length}. Нових власних вправ: ${newC.length}. Додати до поточних даних?`, 'Додати')) return;
  S.workouts.push(...newW); S.custom.push(...newC); save(); render(); toast('Імпортовано');
}

/* ========== Події ========== */
document.addEventListener('click', async e => {
  unlockAudio();
  const t = e.target.closest('[data-act], [data-tab]'); if (!t) return;
  if (t.dataset.tab) { setTab(t.dataset.tab); return; }
  const act = t.dataset.act, i = +t.dataset.i, s = +t.dataset.s;
  switch (act) {
    case 'close-sheet': closeSheet(); break;
    case 'start': newWorkout(); openPicker(); break;
    case 'repeat': repeatWorkout(t.dataset.id); break;
    case 'goto-settings': setTab('settings'); break;
    case 'pick': openPicker(); break;
    case 'finish': finishWorkout(); break;
    case 'cancel':
      if (await ask('Скасувати тренування? Записані підходи не збережуться.', 'Скасувати', true)) { S.active = null; save(); stopRest(); render(); }
      break;
    case 'add-set': {
      const sets = S.active.items[i].sets; const last = sets[sets.length - 1];
      sets.push(last ? { w: last.w, r: last.r, t: last.t, done: false } : { done: false });
      save(); render(); break;
    }
    case 'del-set': S.active.items[i].sets.pop(); save(); render(); break;
    case 'done': {
      const it = S.active.items[i], set = it.sets[s];
      if (!set.done) {
        // якщо поле порожнє — беремо значення з «минулого разу»
        const prev = lastSetsFor(it.exId); const p = prev && prev[s];
        const ex = exById(it.exId) || { type: 'w' };
        if (p) { if (set.w == null && p.w != null) set.w = p.w; if (set.r == null && p.r != null) set.r = p.r; if (set.t == null && p.t != null) set.t = p.t; }
        const filled = ex.type === 't' ? set.t != null : set.r != null;
        if (!filled) { toast(ex.type === 't' ? 'Вкажіть час' : 'Вкажіть кількість повторів'); return; }
        set.done = true; save(); render();
        if (ex.type !== 't') startRest();
      } else { set.done = false; save(); render(); }
      break;
    }
    case 'ex-menu': openExMenu(i); break;
    case 'ex-info': openExInfo(t.dataset.id); break;
    case 'open-w': openWorkout(t.dataset.id); break;
    case 'exg': ui.group = t.dataset.g; render(); break;
    case 'new-custom': openCustomForm(); break;
    case 'rest-minus': if (timer.end) { timer.end -= 15000; tickRest(); } break;
    case 'rest-plus': if (timer.end) { timer.end += 15000; timer.total += 15; tickRest(); } break;
    case 'rest-stop': stopRest(); break;
    case 'export': doExport(); break;
    case 'import': $('#importfile').click(); break;
    case 'persist':
      try { const ok = await navigator.storage.persist(); toast(ok ? 'Захист увімкнено' : 'Браузер відмовив. Встановіть застосунок на головний екран'); } catch (er) { toast('Не підтримується'); }
      fillStorageInfo(); break;
    case 'wipe':
      if (await ask('Видалити ВСІ тренування і власні вправи? Це не можна скасувати.', 'Видалити все', true)
        && await ask('Точно? Спершу краще зробити експорт.', 'Так, видалити', true)) { S = defaults(); save(); stopRest(); render(); toast('Усі дані видалено'); }
      break;
  }
});

document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'exq') {
    ui.q = t.value.trim(); const pos = t.selectionStart; render();
    const n = $('#exq'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (er) { /* ignore */ }
    return;
  }
  if (t.dataset.f && S.active) {
    const set = S.active.items[+t.dataset.i].sets[+t.dataset.s];
    const v = num(t.value);
    set[t.dataset.f] = t.dataset.f === 'r' && v != null ? Math.round(v) : v;
    save();
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'rest') { S.settings.rest = +e.target.value; save(); toast('Збережено'); }
  if (e.target.id === 'importfile' && e.target.files[0]) { doImport(e.target.files[0]); e.target.value = ''; }
});
// Enter у полі ваги → перехід до повторів
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.dataset.f) return;
  const inputs = [...document.querySelectorAll('input[data-f]')]; const k = inputs.indexOf(e.target);
  if (inputs[k + 1]) { e.preventDefault(); inputs[k + 1].focus(); } else e.target.blur();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) tickRest(); });

/* ========== Старт ========== */
render();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => { });
}
