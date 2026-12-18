'use strict';
/* =====================================================================
   v5: сповіщення про підхід, екран без сну, календар і серія,
   картинка для поширення, КБЖВ у підсумку тренування
   ===================================================================== */

/* ---------- Кінець відпочинку: звук, вібрація, сповіщення ---------- */
function restDone(total, late) {
  beep();
  const msg = 'Час для наступного підходу 💪';
  if (document.hidden && S.settings.notify && 'Notification' in window && Notification.permission === 'granted') {
    const opts = { body: `Відпочинок ${fmtClock(total)} завершено`, tag: 'rest', renotify: true, vibrate: [300, 150, 300], icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' };
    const fallback = () => { try { new Notification(msg, opts); } catch (e) { /* ignore */ } };
    if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then(r => r.showNotification(msg, opts)).catch(fallback);
    else fallback();
  }
  toast(late > 5 ? `Відпочинок завершився ${fmtClock(late)} тому — час підходу` : msg);
}

/* ---------- Не вимикати екран під час тренування ---------- */
let wakeLock = null;
async function syncWakeLock() {
  const want = !!(S.active && S.settings.wake && !document.hidden);
  try {
    if (want && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!want && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', syncWakeLock);
// після кожного перемальовування (почали / завершили тренування)
const _render = render;
render = function () { _render(); syncWakeLock(); };

function settingsExtras() {
  const hasN = 'Notification' in window;
  const perm = hasN ? Notification.permission : 'unsupported';
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iPhone|iPad/i.test(navigator.userAgent);
  return `<h2>Сповіщення і екран</h2>
  <div class="card">
    <label class="tgl"><input type="checkbox" id="notify" ${S.settings.notify && perm === 'granted' ? 'checked' : ''} ${hasN ? '' : 'disabled'}>
      <span>Сповіщення «час для наступного підходу», коли застосунок згорнутий</span></label>
    <p class="small muted">${!hasN ? (ios && !standalone ? 'На iPhone сповіщення доступні лише для застосунку, встановленого на початковий екран (iOS 16.4+).' : 'Цей браузер не підтримує сповіщення.')
      : perm === 'denied' ? 'Сповіщення заборонені в налаштуваннях браузера/телефону для цього сайту.'
        : 'Спрацьовує, поки телефон не «приспав» застосунок: на Android зазвичай працює і з вимкненим екраном, на iPhone система призупиняє вебзастосунки у фоні — там надійніше увімкнути опцію нижче.'}</p>
    <label class="tgl"><input type="checkbox" id="wake" ${S.settings.wake ? 'checked' : ''} ${'wakeLock' in navigator ? '' : 'disabled'}>
      <span>Не вимикати екран під час тренування</span></label>
    <p class="small muted">${'wakeLock' in navigator ? 'Екран не гасне, поки йде тренування, тож таймер точно пролунає. Витрачає трохи більше заряду.' : 'Цей браузер не підтримує утримання екрана.'}</p>
  </div>`;
}
document.addEventListener('change', async e => {
  if (e.target.id === 'notify') {
    if (e.target.checked) {
      let p = Notification.permission;
      if (p === 'default') { try { p = await Notification.requestPermission(); } catch (er) { p = 'denied'; } }
      S.settings.notify = p === 'granted';
      if (!S.settings.notify) { e.target.checked = false; toast('Дозвіл на сповіщення не надано'); } else toast('Сповіщення увімкнено');
    } else S.settings.notify = false;
    save();
  }
  if (e.target.id === 'wake') { S.settings.wake = e.target.checked; save(); syncWakeLock(); toast(S.settings.wake ? 'Екран не вимикатиметься під час тренування' : 'Вимкнено'); }
});

/* ---------- Календар і серія тижнів ---------- */
function weekStart(ts) { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.getTime(); }
function prevWeek(ts) { const d = new Date(ts); d.setDate(d.getDate() - 7); return weekStart(d.getTime()); }
function weekStreaks() {
  const weeks = new Set(S.workouts.map(w => weekStart(w.start)));
  let cur = weekStart(Date.now()), n = 0;
  if (!weeks.has(cur)) cur = prevWeek(cur);       // поточний тиждень ще не закінчився
  while (weeks.has(cur)) { n++; cur = prevWeek(cur); }
  const sorted = [...weeks].sort((a, b) => a - b); let best = 0, run = 0, last = null;
  for (const w of sorted) { run = last != null && prevWeek(w) === last ? run + 1 : 1; best = Math.max(best, run); last = w; }
  return { cur: n, best, thisWeek: weeks.has(weekStart(Date.now())) };
}
const tyzhn = n => n % 10 === 1 && n % 100 !== 11 ? 'тиждень' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'тижні' : 'тижнів';
function statsBlock(thisWeek) {
  const st = weekStreaks();
  return `<div class="stats">
    <div class="stat"><b>${thisWeek}</b><span>за 7 днів</span></div>
    <div class="stat"><b>🔥 ${st.cur}</b><span>${tyzhn(st.cur)} поспіль</span></div>
    <div class="stat"><b>${S.workouts.length}</b><span>усього</span></div>
  </div>
  ${st.cur && !st.thisWeek ? `<p class="small warn-text center-l">Цього тижня ще не було тренування — серія ${st.cur} ${tyzhn(st.cur)} під загрозою.</p>` : ''}
  ${st.best > st.cur ? `<p class="small muted center-l">Рекордна серія: ${st.best} ${tyzhn(st.best)}</p>` : ''}`;
}
function viewCalendar() {
  const now = new Date();
  const base = ui.cal ? new Date(ui.cal) : new Date(now.getFullYear(), now.getMonth(), 1);
  const y = base.getFullYear(), m = base.getMonth();
  const byDay = {};
  for (const w of S.workouts) { const k = dateKey(new Date(w.start)); (byDay[k] ||= []).push(w); }
  const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate(), lead = (first.getDay() + 6) % 7;
  const today = todayKey();
  let cells = '', count = 0;
  for (let i = 0; i < lead; i++) cells += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const k = dateKey(new Date(y, m, d)), ws = byDay[k];
    if (ws) count += ws.length;
    cells += ws ? `<button class="cd has ${k === today ? 'today' : ''}" data-act="cal-day" data-d="${k}">${d}</button>`
      : `<span class="cd ${k === today ? 'today' : ''}">${d}</span>`;
  }
  const isCur = y === now.getFullYear() && m === now.getMonth();
  return `<div class="card cal">
    <div class="row between cal-head"><button class="icon" data-act="cal-nav" data-d="-1" aria-label="Попередній місяць">‹</button>
      <b>${MONTHS_NOM[m]} ${y}</b><button class="icon" data-act="cal-nav" data-d="1" ${isCur ? 'disabled' : ''} aria-label="Наступний місяць">›</button></div>
    <div class="cal-grid">${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'].map(d => `<span class="cw">${d}</span>`).join('')}${cells}</div>
    <div class="small muted">Тренувань за місяць: <b>${count}</b></div>
  </div>`;
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'cal-nav') {
    const now = new Date(); const b = ui.cal ? new Date(ui.cal) : new Date(now.getFullYear(), now.getMonth(), 1);
    b.setMonth(b.getMonth() + +t.dataset.d); ui.cal = b.getTime(); render();
  }
  if (a === 'cal-day') {
    const ws = S.workouts.filter(w => dateKey(new Date(w.start)) === t.dataset.d).sort((x, y) => x.start - y.start);
    if (ws.length === 1) openSummary(ws[0].id);
    else openSheet(`<div class="sheet-head"><b>${esc(fmtDate(ws[0].start))}</b><button class="icon" data-act="close-sheet">✕</button></div>
      <div class="sheet-body">${ws.map(workoutCard).join('')}</div>`);
  }
  if (a === 'goto-food') { closeSheet(); fs.date = todayKey(); setTab('food'); }
  if (a === 'share-w') openShare(t.dataset.id);
});

/* ---------- КБЖВ у підсумку тренування ---------- */
function dayFoodBlock(w, fresh) {
  const k = dateKey(new Date(w.start));
  const list = S.food.log[k] || [];
  const norm = calcNorm(S.food.profile);
  if (!list.length) return `<div class="card food-day small"><b>🍎 Харчування ${fresh ? 'сьогодні' : 'в цей день'}</b>
    <div class="muted">${fresh ? 'Сьогодні ще нічого не записано.' : 'У цей день їжу не записано.'}</div>
    ${fresh ? '<button class="link small" data-act="goto-food">Записати їжу →</button>' : ''}</div>`;
  const t = sumEntries(list);
  let status = '';
  if (norm) {
    const lack = norm.p - t.p;
    status = lack <= 0 ? `<div class="ok-text">✅ Білка достатньо: ${r0(t.p)} з ${norm.p} г</div>`
      : `<div class="warn-text">${fresh ? 'До норми білка ще' : 'Не вистачило'} ${r0(lack)} г (${r0(t.p)} з ${norm.p} г)</div>`;
  }
  return `<div class="card food-day small"><b>🍎 Харчування ${fresh ? 'сьогодні' : 'в цей день'}</b>
    <div>${r0(t.k)}${norm ? ` / ${norm.kcal}` : ''} ккал · Б ${r0(t.p)} · Ж ${r0(t.f)} · В ${r0(t.c)} г</div>${status}
    ${norm ? '' : '<div class="muted">Вкажіть свої параметри в «Харчуванні», щоб бачити норму білка.</div>'}
    ${fresh ? '<button class="link small" data-act="goto-food">Відкрити щоденник →</button>' : ''}</div>`;
}
function trainingDayChip(k) {
  const n = S.workouts.filter(w => dateKey(new Date(w.start)) === k).length + (S.active && dateKey(new Date(S.active.start)) === k ? 1 : 0);
  if (!n) return '';
  const norm = calcNorm(S.food.profile); const t = sumEntries(S.food.log[k] || []);
  const prot = norm ? (t.p >= norm.p ? ' · білок: норму виконано ✅' : ` · до норми білка ще ${r0(norm.p - t.p)} г`) : '';
  return `<div class="train-chip">🏋️ День тренування${prot}</div>`;
}

/* ---------- Картинка для поширення ---------- */
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); return this;
  };
}
function svgImage(svg) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
}
function fitText(g, text, maxW) {
  if (g.measureText(text).width <= maxW) return text;
  let s = text; while (s.length > 1 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
async function makeShareImage(w, format) {
  const st = workoutStats(w), prs = personalRecords(w);
  const p = w.prog && progById(w.prog.id); const dayName = p && p.days[w.prog.day] ? p.days[w.prog.day].name : '';
  const story = format === 'story';
  const W = 1080, H = story ? 1920 : 1350, pad = 80;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#1d2028'); bg.addColorStop(1, '#0f1115');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic';
  let y = story ? 190 : 130;
  g.fillStyle = '#ff7a1a'; g.font = `700 32px ${FONT}`; g.fillText('ТРЕНУВАННЯ', pad, y);
  y += 78; g.fillStyle = '#eef0f3'; g.font = `800 66px ${FONT}`;
  const d = new Date(w.start);
  g.fillText(`${d.getDate()} ${MONTHS[d.getMonth()]}`, pad, y);
  if (dayName) { y += 58; g.fillStyle = '#c9ced6'; g.font = `600 42px ${FONT}`; g.fillText(fitText(g, dayName, W - pad * 2), pad, y); }
  // показники
  y += story ? 110 : 90;
  const tiles = [[fmtDur(st.dur), 'тривалість'], [fmt(Math.round(st.vol)) + ' кг', 'піднято'], [String(st.sets), 'підходів'],
    [st.avgRest != null ? fmtRest(st.avgRest) : String(st.n), st.avgRest != null ? 'між підходами' : 'вправ']];
  const cols = 4, tw = (W - pad * 2 - (cols - 1) * 24) / cols, th = story ? 170 : 150;
  tiles.forEach(([v, l], i) => {
    const x = pad + (i % cols) * (tw + 24), ty = y + Math.floor(i / cols) * (th + 24);
    g.fillStyle = '#262a33'; g.beginPath(); g.roundRect(x, ty, tw, th, 24); g.fill();
    g.fillStyle = '#eef0f3'; g.font = `800 ${story ? 44 : 46}px ${FONT}`; g.textAlign = 'center';
    g.fillText(fitText(g, v, tw - 20), x + tw / 2, ty + th / 2 + 6);
    g.fillStyle = '#8b93a1'; g.font = `500 ${story ? 30 : 26}px ${FONT}`; g.fillText(l, x + tw / 2, ty + th / 2 + (story ? 52 : 46));
    g.textAlign = 'left';
  });
  y += Math.ceil(tiles.length / cols) * (th + 24) + (story ? 40 : 30);
  // мапа м'язів
  const img = await svgImage(bodySvg(st.scores).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
  const items = w.items.map(it => [work(it.sets).length, (exById(it.exId) || it).name]).filter(x => x[0]);
  const fy = H - (story ? 120 : 90);          // рядок з підписом
  const listEnd = fy - (prs.length ? 140 : 70); // список не має заходити на рекорди й підпис
  if (story) {
    const bw = 640, bh = bw * 222 / 250; g.drawImage(img, (W - bw) / 2, y, bw, bh); y += bh + 60;
    const lh = 62, fit = Math.max(1, Math.floor((listEnd - y) / lh));
    const max = items.length > fit ? fit - 1 : fit;
    g.font = `600 38px ${FONT}`;
    items.slice(0, max).forEach(([n, name], i) => {
      g.fillStyle = '#ff7a1a'; g.fillText(`${n}×`, pad, y + i * lh);
      g.fillStyle = '#eef0f3'; g.fillText(fitText(g, name, W - pad * 2 - 90), pad + 90, y + i * lh);
    });
    if (items.length > max) { g.fillStyle = '#8b93a1'; g.fillText(`…і ще ${items.length - max}`, pad, y + max * lh); }
  } else {
    const bw = 440, bh = bw * 222 / 250; g.drawImage(img, W - pad - bw + 20, y - 10, bw, bh);
    const lw = W - pad * 2 - bw, fit = Math.max(1, Math.floor((listEnd - y - 40) / 56)), max = items.length > fit ? fit - 1 : fit;
    g.font = `600 34px ${FONT}`;
    items.slice(0, max).forEach(([n, name], i) => {
      g.fillStyle = '#ff7a1a'; g.fillText(`${n}×`, pad, y + 40 + i * 56);
      g.fillStyle = '#eef0f3'; g.fillText(fitText(g, name, lw - 80), pad + 76, y + 40 + i * 56);
    });
    if (items.length > max) { g.fillStyle = '#8b93a1'; g.fillText(`…і ще ${items.length - max}`, pad, y + 40 + max * 56); }
  }
  // рекорди і підпис
  if (prs.length) {
    g.fillStyle = '#ffb020'; g.font = `700 36px ${FONT}`;
    g.fillText(`🏆 ${prs.length === 1 ? 'Новий рекорд' : `Нових рекордів: ${prs.length}`}`, pad, fy - 70);
  }
  g.fillStyle = '#ff7a1a'; g.beginPath(); g.roundRect(pad, fy - 34, 48, 48, 12); g.fill();
  g.fillStyle = '#14161a'; g.fillRect(pad + 10, fy - 13, 28, 6); g.fillRect(pad + 8, fy - 22, 7, 24); g.fillRect(pad + 33, fy - 22, 7, 24);
  g.fillStyle = '#eef0f3'; g.font = `800 38px ${FONT}`; g.fillText('Зал', pad + 64, fy + 2);
  g.fillStyle = '#8b93a1'; g.font = `500 28px ${FONT}`; g.fillText('журнал тренувань', pad + 140, fy);
  return new Promise(res => c.toBlob(res, 'image/png'));
}
function openShare(id) {
  const w = S.workouts.find(x => x.id === id); if (!w) return;
  let format = 'square', file = null, url = null, busy = 0;
  const testFile = new File([''], 'a.png', { type: 'image/png' });
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [testFile] }));
  const el = openSheet(`
    <div class="sheet-head"><b>Поділитися тренуванням</b><button class="icon" data-act="close-sheet">✕</button></div>
    <div class="sheet-body scroll">
      <div class="seg" id="sfmt"><button class="on" data-f="square">Пост 4:5</button><button data-f="story">Сторіз 9:16</button></div>
      <div class="share-prev"><img id="simg" alt="Підсумок тренування"></div>
      <p class="small muted">Зображення створюється на телефоні й нікуди не надсилається, доки ви самі ним не поділитесь.</p>
    </div>
    <div class="sheet-foot row gap">${canShare ? '<button class="btn primary grow" id="sgo">📤 Поділитися</button>' : ''}<button class="btn ${canShare ? 'ghost' : 'primary grow'}" id="ssave">⬇ Зберегти</button></div>`, { full: true });
  const name = () => `trenuvannya-${dateKey(new Date(w.start))}-${format}.png`;
  const build = async () => {
    const my = ++busy; file = null; $('#simg').style.opacity = 0.4;
    const blob = await makeShareImage(w, format); if (my !== busy || !$('#simg')) return;
    file = new File([blob], name(), { type: 'image/png' });
    if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob);
    $('#simg').src = url; $('#simg').style.opacity = 1;
  };
  build();
  window._sheetCleanup = () => { if (url) URL.revokeObjectURL(url); };
  el.addEventListener('click', e => {
    const f = e.target.closest('[data-f]');
    if (f) { format = f.dataset.f; el.querySelectorAll('#sfmt button').forEach(b => b.classList.toggle('on', b === f)); build(); return; }
    if (!file) { if (e.target.id === 'sgo' || e.target.id === 'ssave') toast('Зачекайте, зображення готується…'); return; }
    if (e.target.id === 'sgo') navigator.share({ files: [file] }).catch(() => { });
    if (e.target.id === 'ssave') {
      const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      if (/iPhone|iPad/i.test(navigator.userAgent)) toast('Якщо відкрилося зображення — затисніть його і оберіть «Зберегти»');
    }
  });
}

