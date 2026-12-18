'use strict';
/* =====================================================================
   Харчування: щоденник, норма КБЖВ, база продуктів, сканер штрихкодів
   ===================================================================== */

const MEALS = [{ id: 'breakfast', name: 'Сніданок' }, { id: 'lunch', name: 'Обід' }, { id: 'dinner', name: 'Вечеря' }, { id: 'snack', name: 'Перекуси' }];
const ACTIVITY = [
  { v: 1.2, name: 'Мінімальна', d: 'сидяча робота, без тренувань' },
  { v: 1.375, name: 'Легка', d: '1–3 тренування на тиждень' },
  { v: 1.55, name: 'Помірна', d: '3–5 тренувань на тиждень' },
  { v: 1.725, name: 'Висока', d: '6–7 тренувань на тиждень' },
  { v: 1.9, name: 'Дуже висока', d: 'фізична робота + щоденні тренування' },
];
const GOALS = [{ id: 'keep', name: 'Підтримка ваги', k: 1 }, { id: 'loss', name: 'Схуднення (−15%)', k: 0.85 }, { id: 'gain', name: 'Набір маси (+10%)', k: 1.1 }];

const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => dateKey(new Date());
const keyToDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const fs = { date: todayKey() };
const F = () => S.food;
const r0 = n => Math.round(n || 0);
const r1 = n => Math.round((n || 0) * 10) / 10;

/* ---------- Розрахунок норми ---------- */
function calcNorm(pr) {
  if (!pr || !pr.weight || !pr.height || !pr.age) return null;
  const w = pr.weight, h = pr.height, a = pr.age;
  let bmr, method, lbm = null;
  if (pr.bf && pr.bf > 3 && pr.bf < 60) {
    lbm = w * (1 - pr.bf / 100);
    bmr = 370 + 21.6 * lbm; method = 'Кетча–МакАрдла (враховує % жиру)';
  } else {
    bmr = 10 * w + 6.25 * h - 5 * a + (pr.sex === 'f' ? -161 : 5); method = 'Міффліна–Сан Жеора';
  }
  const act = pr.activity || 1.2;
  const tdee = bmr * act;
  const goal = GOALS.find(g => g.id === pr.goal) || GOALS[0];
  const kcal = tdee * goal.k;
  // Білок: на кг ваги (або на кг сухої маси, якщо відомий % жиру)
  const p = lbm ? lbm * (goal.id === 'loss' ? 2.4 : 2.1) : w * (goal.id === 'loss' ? 2.0 : goal.id === 'gain' ? 1.8 : 1.6);
  // Жири: ~27% калорій, але не менше 0,7 г/кг
  const f = Math.max(kcal * 0.27 / 9, w * 0.7);
  const c = Math.max(0, (kcal - p * 4 - f * 9) / 4);
  return { bmr: r0(bmr), tdee: r0(tdee), kcal: r0(kcal), p: r0(p), f: r0(f), c: r0(c), method, lbm: lbm && r1(lbm), goal, act };
}

/* ---------- Продукти ---------- */
const allFoods = () => F().foods.concat(BASE_FOODS);
const foodById = id => F().foods.find(f => f.id === id) || BASE_FOODS.find(f => f.id === id);
const entryTotals = e => { const k = e.g / 100; return { k: e.per.k * k, p: e.per.p * k, f: e.per.f * k, c: e.per.c * k }; };
function sumEntries(list) {
  const t = { k: 0, p: 0, f: 0, c: 0 };
  for (const e of list) { const x = entryTotals(e); t.k += x.k; t.p += x.p; t.f += x.f; t.c += x.c; }
  return t;
}
function recentFoods(limit = 40) {
  const out = [], seen = new Set(), lastG = {};
  for (const k of Object.keys(F().log).sort().reverse()) {
    for (const e of F().log[k].slice().reverse()) {
      if (!(e.foodId in lastG)) lastG[e.foodId] = e.g;
      if (seen.has(e.foodId)) continue;
      seen.add(e.foodId);
      out.push(foodById(e.foodId) || { id: e.foodId, name: e.name, brand: e.brand, per: e.per, unit: e.unit || 'г', gone: true });
      if (out.length >= limit) return { list: out, lastG };
    }
  }
  return { list: out, lastG };
}
const perLine = f => `${r0(f.per.k)} ккал · Б ${r1(f.per.p)} · Ж ${r1(f.per.f)} · В ${r1(f.per.c)}`;
function guessMeal() { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 21 ? 'dinner' : 'snack'; }

/* ---------- Головний екран ---------- */
function dayLabel(k) {
  const t = todayKey(); const y = new Date(); y.setDate(y.getDate() - 1);
  const d = keyToDate(k);
  const base = `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return k === t ? `Сьогодні · ${base}` : k === dateKey(y) ? `Вчора · ${base}` : base;
}
function bar(label, val, target, unit) {
  const pct = target ? Math.min(100, 100 * val / target) : 0;
  const over = target && val > target * 1.05;
  return `<div class="mbar"><div class="row between small"><span>${label}</span><span><b>${r0(val)}</b>${target ? ` / ${target}` : ''} ${unit}</span></div>
    <div class="track"><div class="fill ${over ? 'over' : ''}" style="width:${pct}%"></div></div></div>`;
}
function viewNutrition() {
  const day = F().log[fs.date] || [];
  const tot = sumEntries(day);
  const norm = calcNorm(F().profile);
  const left = norm ? norm.kcal - tot.k : null;
  const summary = `<div class="card nsum">
    <div class="kcal-big"><b>${r0(tot.k)}</b>${norm ? `<span> / ${norm.kcal} ккал</span>` : '<span> ккал</span>'}</div>
    ${norm ? `<div class="track big"><div class="fill ${tot.k > norm.kcal * 1.05 ? 'over' : ''}" style="width:${Math.min(100, 100 * tot.k / norm.kcal)}%"></div></div>
      <div class="small ${left < 0 ? 'warn-text' : 'muted'}">${left >= 0 ? `Залишилось ${r0(left)} ккал` : `Перевищено на ${r0(-left)} ккал`}</div>` : ''}
    <div class="mbars">${bar('Білки', tot.p, norm && norm.p, 'г')}${bar('Жири', tot.f, norm && norm.f, 'г')}${bar('Вуглеводи', tot.c, norm && norm.c, 'г')}</div>
    ${norm ? '' : `<button class="btn primary" data-nact="profile">Розрахувати мою норму</button>`}
  </div>`;
  const meals = MEALS.map(m => {
    const list = day.filter(e => e.meal === m.id);
    const mt = sumEntries(list);
    return `<div class="card meal">
      <div class="row between"><b>${m.name}</b><span class="muted small">${list.length ? r0(mt.k) + ' ккал' : ''}</span></div>
      ${list.map(e => { const x = entryTotals(e); return `<button class="entry" data-nact="edit-entry" data-id="${e.id}">
        <span class="grow"><span class="ename">${esc(e.name)}</span><small>${fmt(e.g)} ${esc(e.unit || 'г')} · Б ${r0(x.p)} · Ж ${r0(x.f)} · В ${r0(x.c)}</small></span><b>${r0(x.k)}</b></button>`; }).join('')}
      <button class="link small add-to" data-nact="search" data-meal="${m.id}">＋ Додати</button>
    </div>`;
  }).join('');
  const isToday = fs.date === todayKey();
  return `<h1>Харчування</h1>
  <div class="daynav"><button class="icon" data-nact="day" data-d="-1" aria-label="Попередній день">‹</button>
    <b>${esc(dayLabel(fs.date))}</b>
    <button class="icon" data-nact="day" data-d="1" ${isToday ? 'disabled' : ''} aria-label="Наступний день">›</button></div>
  ${trainingDayChip(fs.date)}
  ${summary}
  <div class="row gap quick"><button class="btn primary grow" data-nact="scan">📷 Сканувати</button><button class="btn ghost grow" data-nact="search">🔍 Пошук</button></div>
  ${meals}
  <button class="btn ghost" data-nact="profile">⚖️ Мої параметри і норма</button>`;
}

/* ---------- Пошук продукту ---------- */
function openFoodSearch(meal) {
  let q = '', mode = Object.keys(F().log).length ? 'recent' : 'all', cat = 'all';
  const el = openSheet(`
    <div class="sheet-head"><b>Додати продукт</b><button class="icon" data-act="close-sheet">✕</button></div>
    <div class="sheet-tools">
      <input type="search" id="fq" placeholder="Пошук: гречка, курка, сир…" autocomplete="off">
      <div class="row gap fbtns"><button class="btn small ghost grow" data-f="scan">📷 Сканувати</button><button class="btn small ghost grow" data-f="new">＋ Свій продукт</button></div>
      <div id="fmode"></div><div class="chips" id="fcats"></div>
    </div>
    <div class="sheet-body scroll" id="flist"></div>`, { full: true });
  const draw = () => {
    $('#fmode').innerHTML = `<div class="seg">${[['recent', 'Нещодавні'], ['all', 'Усі'], ['mine', 'Мої']].map(([id, n]) => `<button class="${id === mode ? 'on' : ''}" data-mode="${id}">${n}</button>`).join('')}</div>`;
    $('#fcats').innerHTML = mode === 'all' ? [{ id: 'all', name: 'Усі' }, ...FOOD_CATS].map(c => `<button class="chip ${c.id === cat ? 'on' : ''}" data-cat="${c.id}">${esc(c.name)}</button>`).join('') : '';
    const { list: rec, lastG } = recentFoods();
    let list = q ? allFoods() : mode === 'recent' ? rec : mode === 'mine' ? F().foods.slice() : allFoods();
    if (!q && mode === 'all' && cat !== 'all') list = list.filter(f => f.cat === cat);
    if (q) list = list.filter(f => matchQ(f.name + ' ' + (f.brand || ''), q));
    $('#flist').innerHTML = list.length ? list.map(f => `<button class="food-item" data-fid="${esc(f.id)}">
        <span class="grow"><b>${esc(f.name)}</b>${f.brand ? `<small class="brand">${esc(f.brand)}</small>` : ''}<small>${perLine(f)} на 100 ${esc(f.unit || 'г')}</small></span>
        ${lastG[f.id] ? `<i class="small muted">${fmt(lastG[f.id])} ${esc(f.unit || 'г')}</i>` : ''}</button>`).join('')
      : `<p class="muted center">${mode === 'recent' && !q ? 'Тут з’являться продукти, які ви додавали.' : mode === 'mine' && !q ? 'Тут будуть продукти, які ви відсканували або створили.' : 'Нічого не знайдено.'}<br><br><button class="link" data-f="new">Створити свій продукт</button></p>`;
    el._lastG = lastG; el._rec = rec;
  };
  draw();
  $('#fq').addEventListener('input', e => { q = e.target.value.trim(); draw(); });
  el.addEventListener('click', e => {
    const m = e.target.closest('[data-mode]'); if (m) { mode = m.dataset.mode; cat = 'all'; draw(); return; }
    const c = e.target.closest('[data-cat]'); if (c) { cat = c.dataset.cat; draw(); return; }
    const b = e.target.closest('[data-f]');
    if (b && b.dataset.f === 'scan') { openScanner(meal); return; }
    if (b && b.dataset.f === 'new') { openFoodForm({ name: q }, f => openAmount(f, { meal })); return; }
    const it = e.target.closest('[data-fid]');
    if (it) {
      const id = it.dataset.fid;
      const f = foodById(id) || el._rec.find(x => x.id === id);
      if (f) openAmount(f, { meal, grams: el._lastG[id] });
    }
  });
}

/* ---------- Кількість ---------- */
function openAmount(food, { meal, grams, entry } = {}) {
  const unit = food.unit || 'г';
  let g = entry ? entry.g : grams || (food.portion && food.portion.g) || 100;
  let curMeal = entry ? entry.meal : meal || guessMeal();
  const per = entry ? entry.per : food.per;
  const isMine = F().foods.some(f => f.id === food.id);
  const chips = [...(food.portion ? [[`${food.portion.name} (${food.portion.g} ${unit})`, food.portion.g]] : []),
    ...(unit === 'мл' ? [100, 200, 250, 330, 500] : [50, 100, 150, 200, 250]).map(v => [`${v} ${unit}`, v])];
  const el = openSheet(`
    <div class="sheet-head"><b>${esc(food.name)}</b><button class="icon" data-act="close-sheet">✕</button></div>
    <div class="sheet-body">
      ${food.brand ? `<div class="muted small">${esc(food.brand)}</div>` : ''}
      <div class="muted small">На 100 ${unit}: ${perLine({ per })}${food.src === 'off' ? ' · дані Open Food Facts' : ''}</div>
      <div class="amount-row"><input id="ag" inputmode="decimal" value="${fmt(g)}"><span>${unit}</span></div>
      <div class="chips wrap">${chips.map(([l, v]) => `<button class="chip" data-g="${v}">${esc(l)}</button>`).join('')}</div>
      <div class="seg" id="ameal">${MEALS.map(m => `<button class="${m.id === curMeal ? 'on' : ''}" data-meal="${m.id}">${m.name}</button>`).join('')}</div>
      <div class="apreview" id="aprev"></div>
      <div class="row gap">${entry ? `<button class="btn danger" data-a="del">Видалити</button>` : ''}
        <button class="btn primary big grow" data-a="ok">${entry ? 'Зберегти' : 'Додати'}</button></div>
      ${isMine ? `<button class="link small edit-food" data-a="edit">✎ Редагувати продукт</button>` : ''}
    </div>`);
  const prev = () => {
    const k = (g || 0) / 100;
    $('#aprev').innerHTML = `<b>${r0(per.k * k)}</b> ккал<span>Б ${r1(per.p * k)} г</span><span>Ж ${r1(per.f * k)} г</span><span>В ${r1(per.c * k)} г</span>`;
  };
  prev();
  const inp = $('#ag');
  if (!entry) setTimeout(() => { inp.focus(); inp.select(); }, 150);
  inp.addEventListener('input', () => { g = num(inp.value); prev(); });
  el.addEventListener('click', async e => {
    const c = e.target.closest('[data-g]'); if (c) { g = +c.dataset.g; inp.value = fmt(g); prev(); return; }
    const m = e.target.closest('[data-meal]'); if (m) { curMeal = m.dataset.meal; el.querySelectorAll('#ameal button').forEach(b => b.classList.toggle('on', b === m)); return; }
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'ok') {
      if (!g || g <= 0) { toast('Вкажіть кількість'); return; }
      if (entry) { entry.g = g; entry.meal = curMeal; }
      else {
        (F().log[fs.date] ||= []).push({ id: uid(), foodId: food.id, name: food.name, brand: food.brand || '', unit, per: { ...per }, g, meal: curMeal, t: Date.now() });
      }
      save(); closeSheet(); render(); toast(entry ? 'Збережено' : `Додано: ${r0(per.k * g / 100)} ккал`);
    }
    if (a === 'del') {
      F().log[fs.date] = (F().log[fs.date] || []).filter(x => x.id !== entry.id);
      if (!F().log[fs.date].length) delete F().log[fs.date];
      save(); closeSheet(); render(); toast('Видалено');
    }
    if (a === 'edit') openFoodForm(food, f => openAmount(f, { meal: curMeal, grams: g }));
  });
}

/* ---------- Свій продукт ---------- */
function openFoodForm(pre = {}, onSaved, note = '') {
  const per = pre.per || {};
  const v = x => x != null ? fmt(x) : '';
  const el = openSheet(`
    <div class="sheet-head"><b>${pre.id ? 'Редагувати продукт' : 'Новий продукт'}</b><button class="icon" data-act="close-sheet">✕</button></div>
    <div class="sheet-body scroll form">
      ${note ? `<div class="card note small">${esc(note)}</div>` : ''}
      <label>Назва<input id="pn" value="${esc(pre.name || '')}" maxlength="100" placeholder="напр. Йогурт грецький 2%"></label>
      <label>Виробник (необов’язково)<input id="pb" value="${esc(pre.brand || '')}" maxlength="60"></label>
      ${pre.barcode ? `<p class="small muted">Штрихкод: ${esc(pre.barcode)}</p>` : ''}
      <div class="seg" id="punit">${['г', 'мл'].map(u => `<button class="${(pre.unit || 'г') === u ? 'on' : ''}" data-u="${u}">на 100 ${u}</button>`).join('')}</div>
      <div class="grid4">
        <label>Ккал<input id="pk" inputmode="decimal" value="${v(per.k)}"></label>
        <label>Білки<input id="pp" inputmode="decimal" value="${v(per.p)}"></label>
        <label>Жири<input id="pf" inputmode="decimal" value="${v(per.f)}"></label>
        <label>Вуглев.<input id="pc" inputmode="decimal" value="${v(per.c)}"></label>
      </div>
      <p class="small muted">Беріть значення з етикетки, колонка «на 100 г». Якщо на етикетці лише кДж — поділіть на 4,184.</p>
      <div class="row gap"><label class="grow">Порція (необов’язково)<input id="ppn" value="${esc(pre.portion ? pre.portion.name : '')}" placeholder="напр. 1 шт"></label>
        <label style="width:110px">грамів<input id="ppg" inputmode="decimal" value="${pre.portion ? fmt(pre.portion.g) : ''}"></label></div>
      <div id="pwarn"></div>
      <button class="btn primary big" id="psave">Зберегти</button>
      ${pre.id ? `<button class="btn danger-text" id="pdel">Видалити продукт</button>` : ''}
    </div>`, { full: true });
  let unit = pre.unit || 'г', warned = false;
  el.addEventListener('click', async e => {
    const u = e.target.closest('[data-u]'); if (u) { unit = u.dataset.u; el.querySelectorAll('#punit button').forEach(b => b.classList.toggle('on', b === u)); return; }
    if (e.target.id === 'pdel') {
      closeSheet();
      if (await ask(`Видалити «${pre.name}» з ваших продуктів? Записи в щоденнику залишаться.`, 'Видалити', true)) { F().foods = F().foods.filter(f => f.id !== pre.id); save(); render(); }
      return;
    }
    if (e.target.id !== 'psave') return;
    const name = $('#pn').value.trim();
    const k = num($('#pk').value), p = num($('#pp').value) ?? 0, f = num($('#pf').value) ?? 0, c = num($('#pc').value) ?? 0;
    if (!name) { toast('Вкажіть назву'); return; }
    if (k == null) { toast('Вкажіть калорійність'); return; }
    if ([k, p, f, c].some(x => x < 0) || p + f + c > 100.5) { $('#pwarn').innerHTML = '<div class="card warn small">Білки + жири + вуглеводи не можуть бути більше 100 г на 100 г. Перевірте значення.</div>'; return; }
    const calc = p * 4 + f * 9 + c * 4;
    if (!warned && k > 20 && Math.abs(calc - k) / k > 0.25) {
      warned = true;
      $('#pwarn').innerHTML = `<div class="card warn small">За БЖВ виходить ≈${r0(calc)} ккал, а вказано ${r0(k)}. Можливо, помилка в цифрах? Якщо все правильно — натисніть «Зберегти» ще раз.</div>`;
      $('#psave').textContent = 'Зберегти все одно';
      return;
    }
    const pn = $('#ppn').value.trim(), pg = num($('#ppg').value);
    const food = {
      id: pre.id || 'm_' + uid(), name, brand: $('#pb').value.trim(), barcode: pre.barcode || '', unit,
      per: { k, p, f, c }, portion: pg ? { name: pn || 'порція', g: pg } : null, src: pre.src || 'user',
    };
    const i = F().foods.findIndex(x => x.id === food.id);
    if (i >= 0) F().foods[i] = food; else F().foods.push(food);
    save(); toast('Продукт збережено');
    if (onSaved) onSaved(food); else { closeSheet(); render(); }
  });
}

/* ---------- Сканер штрихкодів ---------- */
function openScanner(meal) {
  openSheet(`
    <div class="sheet-head"><b>Сканування штрихкоду</b><button class="icon" data-act="close-sheet">✕</button></div>
    <div class="sheet-body">
      <div id="reader"></div>
      <p class="small muted center" id="scanmsg">Наведіть камеру на штрихкод на упаковці</p>
      <div class="row gap"><input id="bcode" inputmode="numeric" placeholder="або введіть цифри штрихкоду" maxlength="14">
        <button class="btn ghost" id="bgo">Знайти</button></div>
    </div>`);
  let sc = null, done = false;
  const finish = code => {
    if (done) return; done = true;
    const stop = sc && sc.isScanning ? sc.stop().catch(() => { }) : Promise.resolve();
    stop.then(() => { window._sheetCleanup = null; lookupBarcode(code, meal); });
  };
  $('#bgo').addEventListener('click', () => {
    const code = $('#bcode').value.replace(/\D/g, '');
    if (code.length < 8) { toast('Штрихкод має містити 8–14 цифр'); return; }
    finish(code);
  });
  if (!window.Html5Qrcode) { $('#scanmsg').textContent = 'Сканер не завантажився. Введіть цифри вручну.'; return; }
  try {
    const F_ = Html5QrcodeSupportedFormats;
    sc = new Html5Qrcode('reader', { formatsToSupport: [F_.EAN_13, F_.EAN_8, F_.UPC_A, F_.UPC_E], useBarCodeDetectorIfSupported: true, verbose: false });
    window._sheetCleanup = () => { try { if (sc && sc.isScanning) sc.stop().catch(() => { }); } catch (e) { /* ignore */ } };
    sc.start({ facingMode: 'environment' },
      { fps: 10, qrbox: (w, h) => ({ width: Math.floor(Math.min(w * 0.85, 320)), height: Math.floor(Math.min(h * 0.45, 160)) }) },
      text => { if (navigator.vibrate) navigator.vibrate(80); finish(text.replace(/\D/g, '')); },
      () => { })
      .catch(err => {
        const m = String(err && (err.name || err.message || err));
        $('#scanmsg').innerHTML = /NotAllowed|Permission/i.test(m)
          ? 'Немає дозволу на камеру. Дозвольте доступ у налаштуваннях браузера або введіть цифри вручну.'
          : 'Не вдалося увімкнути камеру. Введіть цифри штрихкоду вручну.';
      });
  } catch (e) { $('#scanmsg').textContent = 'Камера недоступна. Введіть цифри вручну.'; }
}

async function lookupBarcode(code, meal) {
  // 1. Свої продукти
  const mine = F().foods.find(f => f.barcode === code);
  if (mine) { openAmount(mine, { meal }); return; }
  const notFound = msg => openFoodForm({ barcode: code }, f => openAmount(f, { meal }), msg);
  if (!navigator.onLine) { notFound('Немає інтернету, тому перевірити базу Open Food Facts зараз не вийде. Можна ввести дані з етикетки, і наступного разу сканер знайде цей продукт і без мережі.'); return; }
  openSheet(`<div class="sheet-body"><p class="center">Шукаю в Open Food Facts…<br><span class="small muted">${esc(code)}</span></p></div>`);
  let j = null, status = 0;
  try {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 12000);
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_uk,product_name_en,brands,nutriments,serving_quantity`, { signal: ctl.signal });
    clearTimeout(tm); status = res.status;
    if (res.ok || res.status === 404) j = await res.json().catch(() => null);
  } catch (e) { j = null; }
  if ($('#sheet').hidden) return; // користувач закрив
  if (!j && status !== 404) { notFound('Не вдалося з’єднатися з базою Open Food Facts. Можна ввести дані з етикетки вручну.'); return; }
  if (!j || j.status !== 1 || !j.product) { notFound('Цього продукту немає в базі Open Food Facts. Введіть дані з етикетки (на 100 г). Наступного разу сканер знайде його одразу.'); return; }
  const pr = j.product, n = pr.nutriments || {};
  const val = key => { const x = n[key]; return x === '' || x == null || isNaN(+x) ? null : +x; };
  let k = val('energy-kcal_100g'); if (k == null && val('energy_100g') != null) k = val('energy_100g') / 4.184;
  const per = { k: k != null ? r1(k) : null, p: val('proteins_100g'), f: val('fat_100g'), c: val('carbohydrates_100g') };
  const name = (pr.product_name_uk || pr.product_name || pr.product_name_en || '').trim();
  const brand = (pr.brands || '').split(',')[0].trim();
  const sq = +pr.serving_quantity;
  const draft = { barcode: code, name, brand, per, unit: 'г', src: 'off', portion: sq > 0 ? { name: 'порція', g: sq } : null };
  if (name && Object.values(per).every(x => x != null)) {
    const food = { id: 'm_' + uid(), ...draft };
    F().foods.push(food); save();
    openAmount(food, { meal });
  } else {
    openFoodForm(draft, f => openAmount(f, { meal }), 'Продукт є в базі Open Food Facts, але не всі дані заповнені. Перевірте й доповніть з етикетки.');
  }
}

/* ---------- Мої параметри ---------- */
function openProfile() {
  const pr = F().profile || { sex: 'm', activity: 1.55, goal: 'keep' };
  const v = x => x != null ? fmt(x) : '';
  const el = openSheet(`
    <div class="sheet-head"><b>Мої параметри</b><button class="icon" data-act="close-sheet">✕</button></div>
    <div class="sheet-body scroll form">
      <div class="seg" id="psex">${[['m', 'Чоловік'], ['f', 'Жінка']].map(([id, n]) => `<button class="${pr.sex === id ? 'on' : ''}" data-sex="${id}">${n}</button>`).join('')}</div>
      <div class="grid3">
        <label>Вік<input id="qa" inputmode="numeric" value="${v(pr.age)}"></label>
        <label>Зріст, см<input id="qh" inputmode="decimal" value="${v(pr.height)}"></label>
        <label>Вага, кг<input id="qw" inputmode="decimal" value="${v(pr.weight)}"></label>
      </div>
      <p class="small muted">Необов’язково (з ваг-аналізатора):</p>
      <div class="grid3">
        <label>% жиру<input id="qbf" inputmode="decimal" value="${v(pr.bf)}"></label>
        <label>% м’язів<input id="qmu" inputmode="decimal" value="${v(pr.muscle)}"></label>
        <label>% кісток<input id="qbo" inputmode="decimal" value="${v(pr.bone)}"></label>
      </div>
      <label>Рівень активності<select id="qact">${ACTIVITY.map(a => `<option value="${a.v}" ${a.v === pr.activity ? 'selected' : ''}>${a.name}: ${a.d}</option>`).join('')}</select></label>
      <label>Ціль<select id="qgoal">${GOALS.map(g => `<option value="${g.id}" ${g.id === pr.goal ? 'selected' : ''}>${g.name}</option>`).join('')}</select></label>
      <div id="qres"></div>
      <button class="btn primary big" id="qsave">Зберегти</button>
      <div id="qhist"></div>
    </div>`, { full: true });
  let sex = pr.sex || 'm';
  const read = () => ({
    sex, age: num($('#qa').value), height: num($('#qh').value), weight: num($('#qw').value),
    bf: num($('#qbf').value), muscle: num($('#qmu').value), bone: num($('#qbo').value),
    activity: +$('#qact').value, goal: $('#qgoal').value,
  });
  const show = () => {
    const p = read(), n = calcNorm(p);
    if (!n) { $('#qres').innerHTML = '<p class="small muted">Вкажіть вік, зріст і вагу, і тут з’явиться розрахунок.</p>'; return; }
    $('#qres').innerHTML = `<div class="card norm">
      <div class="kcal-big"><b>${n.kcal}</b><span> ккал на день</span></div>
      <div class="nmacro"><div><b>${n.p} г</b><span>білки</span></div><div><b>${n.f} г</b><span>жири</span></div><div><b>${n.c} г</b><span>вуглеводи</span></div></div>
      <div class="small muted calc">
        Базовий обмін (BMR): <b>${n.bmr}</b> ккал, формула ${esc(n.method)}${n.lbm ? `, суха маса ${fmt(n.lbm)} кг` : ''}.<br>
        × активність ${fmt(n.act)} = <b>${n.tdee}</b> ккал — підтримка ваги.${n.goal.k !== 1 ? `<br>${esc(n.goal.name)}: ${n.kcal} ккал.` : ''}<br>
        Білки ≈ ${fmt(r1(n.p / p.weight))} г/кг ваги, жири ≈ 27% калорій, решта — вуглеводи.
      </div></div>
      ${p.age && p.age < 18 ? '<div class="card warn small">Формули розраховані на дорослих. Для підлітків потреба інша — краще порадитися з лікарем.</div>' : ''}
      <p class="small muted">Це орієнтир: реальна потреба може відрізнятися на 10–15%. Найточніше — 2–3 тижні рахувати калорії і стежити за вагою: якщо вага стоїть, ваша підтримка саме стільки, скільки ви з’їдаєте. % м’язів і кісток зберігаються в історії вимірювань, але на розрахунок не впливають: перевірені формули їх не використовують. % жиру з побутових ваг може помилятися на кілька відсотків.</p>`;
  };
  const hist = () => {
    const ms = (F().measures || []).slice().sort((a, b) => a.d.localeCompare(b.d));
    if (!ms.length) { $('#qhist').innerHTML = ''; return; }
    $('#qhist').innerHTML = `<h3>Історія вимірювань</h3>${ms.length >= 2 ? '<canvas id="wchart" height="160"></canvas>' : ''}
      ${ms.slice().reverse().slice(0, 12).map(m => `<div class="mrow"><span>${esc(dayLabel(m.d).replace(/^(Сьогодні|Вчора) · /, ''))}${m.d.slice(0, 4) !== String(new Date().getFullYear()) ? ' ' + m.d.slice(0, 4) : ''}</span>
        <b>${fmt(m.w)} кг</b><span class="muted">${[m.bf != null ? `жир ${fmt(m.bf)}%` : '', m.muscle != null ? `м’язи ${fmt(m.muscle)}%` : '', m.bone != null ? `кістки ${fmt(m.bone)}%` : ''].filter(Boolean).join(' · ')}</span></div>`).join('')}`;
    if (ms.length >= 2) drawChart($('#wchart'), ms.map(m => ({ x: keyToDate(m.d).getTime(), y: m.w })));
  };
  show(); hist();
  el.addEventListener('input', show);
  el.addEventListener('change', show);
  el.addEventListener('click', e => {
    const s = e.target.closest('[data-sex]'); if (s) { sex = s.dataset.sex; el.querySelectorAll('#psex button').forEach(b => b.classList.toggle('on', b === s)); show(); return; }
    if (e.target.id !== 'qsave') return;
    const p = read();
    if (!p.age || !p.height || !p.weight) { toast('Вкажіть вік, зріст і вагу'); return; }
    if (p.height < 100 || p.height > 250 || p.weight < 30 || p.weight > 300 || p.age < 10 || p.age > 100) { toast('Перевірте значення: зріст у см, вага в кг'); return; }
    const old = F().profile;
    F().profile = p;
    // запис в історію вимірювань, якщо щось змінилось (один запис на день)
    const changed = !old || ['weight', 'bf', 'muscle', 'bone'].some(k => old[k] !== p[k]);
    if (changed) {
      const d = todayKey(); F().measures = (F().measures || []).filter(m => m.d !== d);
      F().measures.push({ d, w: p.weight, bf: p.bf, muscle: p.muscle, bone: p.bone });
    }
    save(); toast('Збережено'); hist(); render();
  });
}

/* ---------- Події ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-nact]'); if (!t) return;
  const a = t.dataset.nact;
  if (a === 'day') {
    const d = keyToDate(fs.date); d.setDate(d.getDate() + +t.dataset.d);
    if (dateKey(d) > todayKey()) return;
    fs.date = dateKey(d); render(); return;
  }
  if (a === 'search') openFoodSearch(t.dataset.meal);
  if (a === 'scan') openScanner();
  if (a === 'profile') openProfile();
  if (a === 'edit-entry') {
    const e2 = (F().log[fs.date] || []).find(x => x.id === t.dataset.id); if (!e2) return;
    const food = foodById(e2.foodId) || { id: e2.foodId, name: e2.name, brand: e2.brand, per: e2.per, unit: e2.unit };
    openAmount(food, { entry: e2 });
  }
});
