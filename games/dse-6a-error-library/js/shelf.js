import {
  GRADE_RANK, LEVEL_COLORS, colorForGrade,
  compareYearKeys, yearDisplayName, yearShortName, collectAllYears,
  setGradeTable, getGradeTable, gradeOf, gradeForYear, studentRow, yearDetailOf, yearResults,
} from './data.js';
import { FUR_OPTIONS, loadFur, saveFur } from './fur.js';
import { loadProgress } from './progress.js';
import { openReader, closeReader } from './reader.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const sheet = $('sheet');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const FIGURES = [
  '<path d="M10 12q40 90 80 0M4 74h92M50 4v88"/>',
  '<circle cx="50" cy="48" r="32"/><path d="M4 80 82 2M50 48l17-29"/>',
  '<path d="M10 84h80L34 12zM34 12v72"/>',
  '<path d="M4 48q23-70 46 0t46 0M4 48h92"/>',
  '<path d="M10 88V58h16v30M36 88V30h16v58M62 88V12h16v76M4 88h92"/>',
  '<path d="M16 34 50 14l34 20v36L50 90 16 70zM16 34l34 20 34-20M50 54v36"/>',
  '<circle cx="38" cy="48" r="28"/><circle cx="62" cy="48" r="28"/>',
];

const LEVELS = Object.keys(GRADE_RANK).sort((a, b) => GRADE_RANK[a] - GRADE_RANK[b]);

let items = [];
let years = [];
let students = [];

const itemFor = (sid, year) => items.find((i) => i.student_id === sid && i.year === year);
const levelChip = (g) => (g ? `<b class="level" style="--level:${LEVEL_COLORS[g]}">${g}</b>` : '<span class="none">未有</span>');
/** "4 (110/176)" → "110/176"; "4 [卷二估算] PII60%" → "[卷二估算] PII60%" */
const marksOf = (detail) => (detail ? detail.replace(/^\S+\s*/, '').replace(/^\((.*)\)$/, '$1') : '');
/* The drawn cat holds the 3D cat's place until it loads, and stays if the device has no WebGL. */
const perch = '<span class="perch"><svg class="cat" aria-hidden="true"><use href="#cat"/></svg></span>';

/* ---------- entrance: a drawer for every student ---------- */
function renderGate() {
  const fur = loadFur();
  app.className = 'gate';
  app.innerHTML = `
    <div class="gate-intro stage">
      <h1>6A 錯題書架</h1>
      <p>拉開你學號嗰個櫃桶，攞返你嘅錯題簿。</p>
      <div class="gate-cat">
        ${perch}
        <div class="furs" role="group" aria-label="揀貓毛色">
          ${FUR_OPTIONS.map((o) => `<button type="button" data-fur="${o.hex}" style="--c:${o.hex}" aria-label="${o.label}" aria-pressed="${o.hex === fur}"></button>`).join('')}
        </div>
      </div>
    </div>
    <nav class="cabinet" aria-label="揀學號">
      ${students.map((s) => `<a class="drawer" href="#/${s}" aria-label="學號 ${s}"><span>${s}</span></a>`).join('')}
      <a class="drawer teacher" href="#/teacher"><span>老師</span></a>
    </nav>`;
}

/* ---------- shared top bar ---------- */
function topBar(who, tab) {
  const student = who !== 'teacher';
  return `
    <header class="bar">
      <a class="brand" href="#/">6A 錯題書架</a>
      ${student ? `<nav class="tabs">
        <a href="#/${who}" ${tab === 'shelf' ? 'aria-current="page"' : ''}>書架</a>
        <a href="#/${who}/marks" ${tab === 'marks' ? 'aria-current="page"' : ''}>成績</a>
      </nav>` : ''}
      <a class="hall" href="hall.html${student ? `?sid=${who}` : ''}">貓貓走廊</a>
      <a class="who" href="#/">${student ? `學號 ${who}` : '老師'}<span>切換</span></a>
    </header>`;
}

/* ---------- student bookshelf ---------- */
function bookHtml(item) {
  const i = years.indexOf(item.year);
  const grade = gradeOf(item.student_id, item.year);
  const { done, total } = loadProgress(item.student_id, item.year);
  const status = done.length ? `做咗 ${done.length}/${total}` : `${item.pages} 頁`;
  return `
    <a class="slot" data-year="${item.year}" href="#/${item.student_id}/${item.year}" aria-label="${yearDisplayName(item.year)} 錯題簿，${status}${grade ? `，等級 ${grade}` : ''}">
      <span class="book" style="--cloth:${colorForGrade(grade)}"><span class="cover">
        <svg class="figure" viewBox="0 0 100 96" aria-hidden="true">${FIGURES[i % FIGURES.length]}</svg>
        <span class="plate"><small>${item.year.endsWith('S') ? '一試' : 'DSE'}</small><strong>${yearShortName(item.year)}</strong></span>
        ${grade ? `<span class="ribbon">${grade}</span>` : ''}
      </span></span>
      <span class="lip">${status}${done.length ? `<i style="--done:${done.length / total}"></i>` : ''}</span>
    </a>`;
}

function renderShelf(sid) {
  const mine = items.filter((i) => i.student_id === sid).sort((a, b) => compareYearKeys(b.year, a.year));
  const last = mine
    .map((item) => ({ item, ...loadProgress(sid, item.year) }))
    .filter((p) => p.at)
    .sort((a, b) => b.at - a.at)[0];
  app.className = 'library';
  app.innerHTML = `
    ${topBar(sid, 'shelf')}
    <main class="stage">
      <section class="hello">
        <div>
          <h1>${sid} 號嘅書架</h1>
          <p>揀一本開始重做。<span class="tip">隻貓會跳過去幫你打開，<span class="keys">方向鍵都可以帶佢行，</span>撳佢可以摸下。</span></p>
          ${last ? `<a class="resume" href="#/${sid}/${last.item.year}">繼續 ${yearDisplayName(last.item.year)}<span>第 ${last.page} 頁</span></a>` : ''}
        </div>
        ${perch}
      </section>
      <section class="shelf" aria-label="錯題簿">${mine.map(bookHtml).join('')}</section>
    </main>`;
}

/* ---------- student results ---------- */
function trendChart(sid, shown) {
  const W = 720, H = 300, L = 44, R = 20, T = 16, B = 36;
  const x = (i) => L + ((W - L - R) * (i + 0.5)) / shown.length;
  const y = (g) => T + ((H - T - B) * (7 - GRADE_RANK[g])) / 6;
  const line = (pick) => shown
    .map((yr, i) => [x(i), pick(yr)])
    .filter(([, g]) => g)
    .map(([px, g], i) => `${i ? 'L' : 'M'}${px} ${y(g)}`)
    .join('');
  return `
    <svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="每年等級同班中位比較，詳細數字見下表">
      ${LEVELS.map((g) => `<path class="rule" d="M${L} ${y(g)}H${W - R}"/><text class="axis" x="${L - 12}" y="${y(g) + 5}" text-anchor="end">${g}</text>`).join('')}
      <path class="median" d="${line(gradeForYear)}"/>
      <path class="mine" d="${line((yr) => gradeOf(sid, yr))}"/>
      ${shown.map((yr, i) => `<circle class="dot" cx="${x(i)}" cy="${y(gradeOf(sid, yr))}" r="8" style="--level:${LEVEL_COLORS[gradeOf(sid, yr)]}"/>
        <text class="axis" x="${x(i)}" y="${H - 8}" text-anchor="middle">${yr}</text>`).join('')}
    </svg>
    <p class="legend"><span class="k-mine">你</span><span class="k-median">班中位</span></p>`;
}

function renderMarks(sid) {
  const shown = years.filter((y) => gradeOf(sid, y));
  const best = [...shown].sort((a, b) => GRADE_RANK[gradeOf(sid, b)] - GRADE_RANK[gradeOf(sid, a)] || compareYearKeys(b, a))[0];
  app.className = 'library';
  app.innerHTML = `
    ${topBar(sid, 'marks')}
    <main class="paper">
      <h1>${sid} 號嘅成績</h1>
      ${shown.length ? `
        <dl class="facts">
          <div><dt>整體預測</dt><dd>${levelChip(studentRow(sid).pred)}</dd></div>
          <div><dt>最好一年</dt><dd>${levelChip(gradeOf(sid, best))} ${best}</dd></div>
        </dl>
        ${trendChart(sid, shown)}
        <table class="years">
          <thead><tr><th>年份</th><th>等級</th><th>分數</th><th>班中位</th><th>全班</th></tr></thead>
          <tbody>${[...shown].reverse().map((y) => {
            const { roster, n } = yearResults(y);
            return `<tr>
              <th>${itemFor(sid, y) ? `<a href="#/${sid}/${y}">${y}</a>` : y}</th>
              <td>${levelChip(gradeOf(sid, y))}</td>
              <td>${esc(marksOf(yearDetailOf(sid, y)))}</td>
              <td>${levelChip(gradeForYear(y))}</td>
              <td><button type="button" class="link" data-year="${y}" data-sid="${sid}">第 ${roster.findIndex((r) => r.id === sid) + 1}，共 ${n} 人</button></td>
            </tr>`;
          }).join('')}</tbody>
        </table>` : '<p>暫時未有成績紀錄。</p>'}
    </main>`;
}

/* ---------- class results for one year ---------- */
function openYear(year, sid) {
  const { roster, counts, n } = yearResults(year);
  const top = Math.max(...Object.values(counts));
  sheet.innerHTML = `<div>
    <form method="dialog"><h2>${yearDisplayName(year)} 全班成績</h2><button class="close" aria-label="關閉">✕</button></form>
    <p>${n} 人有紀錄，班中位 ${levelChip(gradeForYear(year))}</p>
    <ol class="spread" aria-label="等級分佈">${LEVELS.map((g) => `
      <li style="--level:${LEVEL_COLORS[g]};--h:${(counts[g] || 0) / top}"><span>${counts[g] || 0}</span><i></i><b>${g}</b></li>`).join('')}</ol>
    <ol class="roster">${roster.map((r) => `
      <li ${r.id === sid ? 'class="me"' : ''}><span>${r.id}</span><span>${esc(r.name)}</span><span>${esc(marksOf(r.detail))}</span>${levelChip(r.grade)}</li>`).join('')}</ol>
  </div>`;
  sheet.showModal();
}

/* ---------- teacher: whole class on one grid ---------- */
function renderTeacher() {
  const graded = years.filter((y) => yearResults(y).n);
  app.className = 'library';
  app.innerHTML = `
    ${topBar('teacher')}
    <main class="paper wide">
      <h1>全班一覽</h1>
      <p>撳格仔開該生錯題簿，撳年份睇全班成績，撳學號去該生書架。</p>
      <div class="scroll" tabindex="0" role="region" aria-label="全班一覽表">
        <table class="grid">
          <thead><tr><th>學號</th>${years.map((y) => `<th>${graded.includes(y) ? `<button type="button" class="link" data-year="${y}">${yearShortName(y)}</button>` : yearShortName(y)}</th>`).join('')}</tr></thead>
          <tbody>${students.map((s) => `<tr>
            <th><a href="#/${s}"><b>${s}</b> ${esc(studentRow(s)?.name || '')}</a></th>
            ${years.map((y) => {
              const g = gradeOf(s, y);
              const label = g || '開';
              const style = g ? `class="cell" style="--level:${LEVEL_COLORS[g]}"` : 'class="cell plain"';
              return `<td>${itemFor(s, y)
                ? `<a ${style} href="#/teacher/${s}/${y}" aria-label="學號 ${s}，${yearDisplayName(y)}${g ? `，等級 ${g}` : ''}">${label}</a>`
                : `<span ${g ? style : 'class="cell blank"'}>${g || ''}</span>`}</td>`;
            }).join('')}</tr>`).join('')}</tbody>
          <tfoot><tr><th>班中位</th>${years.map((y) => `<td>${gradeForYear(y) || ''}</td>`).join('')}</tr></tfoot>
        </table>
      </div>
    </main>`;
}

/* ---------- the cat fetches books ---------- */
let cat = null;
let fetching = null;
let hovered = null;
let hoverTimer = 0;

function placeCat() {
  const stage = app.querySelector('.perch')?.closest('.stage');
  if (cat && stage) cat.mount(stage);
}

async function fetchBook(slot) {
  const hurry = fetching === slot;
  fetching = slot;
  if (!hurry) {
    slot.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    await cat?.goTo(slot);
    await cat?.cheer();
    if (fetching !== slot) return;
    slot.classList.add('opening');
    await Promise.all(slot.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
    if (fetching !== slot) return;
  }
  location.hash = slot.hash;
}

// The cat follows the mouse. pointermove, not pointerover: a page drawn under a resting mouse shouldn't call it.
document.addEventListener('pointermove', (e) => {
  const slot = e.target.closest('.slot');
  if (e.pointerType !== 'mouse' || slot === hovered) return;
  hovered = slot;
  clearTimeout(hoverTimer);
  if (slot) hoverTimer = setTimeout(() => { if (!fetching && slot.isConnected) cat?.goTo(slot); }, 160);
});

document.addEventListener('keydown', (e) => {
  const slots = [...app.querySelectorAll('.slot')];
  if (!slots.length || app.inert) return;
  const columns = slots.filter((s) => s.offsetTop === slots[0].offsetTop).length;
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key];
  const now = slots.indexOf(document.activeElement);
  const next = by && (now < 0 ? slots[0] : slots[now + by]);
  if (!next) return;
  e.preventDefault();
  next.focus();
  cat?.goTo(next);
});

/* ---------- routes: #/07, #/07/marks, #/07/2024, #/teacher, #/teacher/07/2024 ---------- */
let page = null;
let openBook = null;
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const teacher = parts[0] === 'teacher';
  const [sid, view] = teacher ? parts.slice(1) : parts;
  const item = view && itemFor(sid, view);
  const home = teacher ? '#/teacher' : `#/${sid}`;
  sheet.close();
  closeReader();
  app.inert = Boolean(item);

  const next = teacher ? 'teacher' : !students.includes(sid) ? 'gate' : view === 'marks' ? `${sid}/marks` : sid;
  const draw = () => {
    if (next === 'teacher') renderTeacher();
    else if (next === 'gate') renderGate();
    else if (view === 'marks') renderMarks(sid);
    else renderShelf(sid);
  };
  if (next !== page) scrollTo(0, 0);
  // Redrawn when a book closes, so progress on the covers is current; scroll is kept.
  if (next !== page || !item) {
    draw();
    placeCat();
  }
  page = next;
  fetching = null;
  // Closing a book puts keyboard focus back on it.
  if (openBook && !item) app.querySelector(`.slot[href="${openBook}"], .grid [href="${openBook}"]`)?.focus({ preventScroll: true });
  openBook = item ? location.hash : null;
  if (item) openReader(item, { home, track: !teacher });
}

document.addEventListener('click', (e) => {
  const fur = e.target.closest('[data-fur]');
  if (fur) {
    saveFur(fur.dataset.fur);
    cat?.setFur(fur.dataset.fur);
    document.documentElement.style.setProperty('--fur', fur.dataset.fur);
    for (const b of document.querySelectorAll('[data-fur]')) b.setAttribute('aria-pressed', b === fur);
  }
  const book = e.target.closest('.slot, .resume');
  if (book && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
    e.preventDefault();
    fetchBook(app.querySelector(`.slot[href="${book.hash}"]`));
  }
  const year = e.target.closest('button[data-year]');
  if (year) openYear(year.dataset.year, year.dataset.sid);
  if (e.target === sheet) sheet.close();
});

async function getJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

async function boot() {
  document.documentElement.style.setProperty('--fur', loadFur());
  try {
    const [catalog, grades] = await Promise.all([
      getJson('catalog.json'),
      getJson('data/student-year-grades.json').catch(() => null),
    ]);
    setGradeTable(grades);
    items = catalog.items;
    years = collectAllYears(catalog, getGradeTable());
    students = [...new Set(items.map((i) => i.student_id))].sort();
  } catch (err) {
    console.error(err);
    app.innerHTML = '<p class="notice">書架載入唔到。請檢查網絡，再重新整理頁面。</p>';
    return;
  }
  addEventListener('hashchange', route);
  route();
  // Loaded last: the shelf works without it, including on devices with no WebGL.
  try {
    const { createShelfCat } = await import('./shelf-cat.js');
    cat = createShelfCat(loadFur());
  } catch (err) {
    console.warn('3D cat unavailable', err);
    return;
  }
  document.body.classList.add('cat-3d');
  placeCat();
  let width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === width) return;
    width = innerWidth;
    placeCat();
  });
}
boot();
