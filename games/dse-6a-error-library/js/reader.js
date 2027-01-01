import { yearDisplayName } from './data.js';
import { loadProgress, saveProgress } from './progress.js';
import { openPdf, questionOn, drawPage } from './pdf-reader.js';

const root = document.getElementById('reader');
const PAPERS = { 1: '卷一', 2: '卷二' };
const ZOOMS = [1, 1.25, 1.5, 2];
let close = () => {};

export function closeReader() {
  close();
  close = () => {};
  root.hidden = true;
  root.replaceChildren();
  document.body.classList.remove('reading');
}

/** Full-screen worksheet reader. `track` turns on the "done" ticks and remembers the page. */
export async function openReader(item, { home, track }) {
  const { student_id: sid, year } = item;
  const url = `library/${item.path}`;
  let progress = loadProgress(sid, year);
  let current = Math.min(progress.page, item.pages);
  let zoom = 0;
  let questions = [];

  root.hidden = false;
  document.body.classList.add('reading');
  root.innerHTML = `
    <header>
      <a class="back" href="${home}" aria-label="返去">←</a>
      <h1>${yearDisplayName(year)}<span>學號 ${sid}</span></h1>
      <div class="zoom"><button type="button" data-zoom="-1" aria-label="縮細">−</button><button type="button" data-zoom="1" aria-label="放大">+</button></div>
      <a class="out" href="${url}" target="_blank" rel="noopener">新分頁</a>
    </header>
    <nav class="rail" aria-label="題目"></nav>
    <div class="pages" tabindex="0"><p class="notice">打開緊…</p></div>
    <footer>
      <button type="button" data-step="-1" aria-label="上一題">‹</button>
      <button type="button" class="where" aria-expanded="false"></button>
      ${track ? '<button type="button" class="tick">做完</button>' : ''}
      <button type="button" data-step="1" aria-label="下一題">›</button>
    </footer>`;
  const rail = root.querySelector('.rail');
  const pages = root.querySelector('.pages');
  const where = root.querySelector('.where');
  const tick = root.querySelector('.tick');

  let open = true;
  let pdf = null;
  let observer = null;
  const abort = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: abort.signal });
  close = () => {
    open = false;
    abort.abort();
    observer?.disconnect();
    pdf?.destroy();
  };

  on(window, 'keydown', (e) => { if (e.key === 'Escape') location.hash = home; });

  const questionAt = (n) => questions.findLast((q) => q.page <= n);
  const sheetOf = (n) => pages.children[n - 1];
  const goTo = (n) => { pages.scrollTop = sheetOf(n).offsetTop - 12; };

  function sync() {
    const q = questionAt(current);
    where.textContent = q ? `${PAPERS[q.paper]} Q${q.number}` : `第 ${current} 頁`;
    where.dataset.page = `${current} / ${pdf.numPages}`;
    if (tick) {
      const done = progress.done.includes(q?.id);
      tick.disabled = !q;
      tick.setAttribute('aria-pressed', done);
      tick.textContent = done ? '做完 ✓' : '做完';
    }
    for (const b of rail.querySelectorAll('[data-q]')) {
      b.ariaCurrent = b.dataset.q === q?.id ? 'true' : null;
      b.classList.toggle('done', progress.done.includes(b.dataset.q));
    }
    rail.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    const count = rail.querySelector('.count');
    if (count) count.textContent = `做咗 ${progress.done.length}/${questions.length}`;
  }

  function buildRail() {
    const group = (paper) => {
      const list = questions.filter((q) => q.paper === paper);
      return list.length ? `<h2>${PAPERS[paper]}<span>${list.length} 題</span></h2><div>${list.map((q) => (
        `<button type="button" data-q="${q.id}" data-page="${q.page}" aria-label="${PAPERS[paper]} 第 ${q.number} 題">${q.number}</button>`)).join('')}</div>` : '';
    };
    rail.innerHTML = `${track ? '<p class="count"></p>' : ''}${group(1)}${group(2)}`;
  }

  function layout() {
    observer?.disconnect();
    const ratio = Number(pages.dataset.ratio);
    const fit = Math.min(pages.clientWidth - 24, 860);
    const width = Math.round(fit * ZOOMS[zoom]);
    pages.replaceChildren(...Array.from({ length: pdf.numPages }, (_, i) => {
      const el = document.createElement('div');
      el.className = 'sheet-page';
      el.dataset.n = i + 1;
      el.style.width = `${width}px`;
      el.style.height = `${Math.round(width * ratio)}px`;
      return el;
    }));
    goTo(current);
    pages.scrollLeft = (pages.scrollWidth - pages.clientWidth) / 2;
    // Only pages near the screen hold a canvas, so a 46-page book stays light on phones.
    observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        target.toggleAttribute('data-near', isIntersecting);
        if (!isIntersecting) { target.replaceChildren(); continue; }
        drawPage(pdf, Number(target.dataset.n), width).then(
          (canvas) => { if (target.hasAttribute('data-near')) target.replaceChildren(canvas); },
          (err) => { if (open) console.error(err); },
        );
      }
    }, { root: pages, rootMargin: '900px 0px' });
    for (const el of pages.children) observer.observe(el);
  }

  const setRail = (show) => {
    root.classList.toggle('show-rail', show);
    where.setAttribute('aria-expanded', show);
  };
  const step = (by) => {
    const stops = questions.length ? questions.map((q) => q.page) : Array.from({ length: pdf.numPages }, (_, i) => i + 1);
    const to = by > 0 ? stops.find((p) => p > current) : stops.findLast((p) => p < current);
    if (to) goTo(to);
  };

  try {
    pdf = await openPdf(url);
    if (!open) { pdf.destroy(); return; }
    const first = (await pdf.getPage(1)).getViewport({ scale: 1 });
    pages.dataset.ratio = first.height / first.width;
    const found = await Promise.all(Array.from({ length: pdf.numPages }, (_, i) => questionOn(pdf, i + 1)));
    if (!open) return;
    questions = found.filter(Boolean);
  } catch (err) {
    if (!open) return;
    console.error(err);
    pages.innerHTML = `<p class="notice">呢本簿開唔到。<br><a class="link" href="${url}" target="_blank" rel="noopener">試下喺新分頁開</a></p>`;
    return;
  }

  buildRail();
  layout();
  sync();
  root.classList.add('ready');
  pages.focus({ preventScroll: true });

  on(pages, 'scroll', () => {
    const middle = pages.scrollTop + pages.clientHeight / 3;
    const n = [...pages.children].findLast((el) => el.offsetTop <= middle)?.dataset.n;
    if (!n || Number(n) === current) return;
    current = Number(n);
    sync();
    if (track) progress = saveProgress(sid, year, { page: current, total: questions.length });
  });
  on(root, 'click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b === where) setRail(!root.classList.contains('show-rail'));
    else if (b.dataset.q) { goTo(Number(b.dataset.page)); setRail(false); }
    else if (b.dataset.step) step(Number(b.dataset.step));
    else if (b.dataset.zoom) {
      zoom = Math.max(0, Math.min(ZOOMS.length - 1, zoom + Number(b.dataset.zoom)));
      layout();
    } else if (b === tick) {
      const { id } = questionAt(current);
      const done = progress.done.includes(id) ? progress.done.filter((d) => d !== id) : [...progress.done, id];
      progress = saveProgress(sid, year, { done, page: current, total: questions.length });
      sync();
    }
  });
  let laidOutAt = pages.clientWidth;
  on(window, 'resize', () => {
    // Phone address bars fire resize on every scroll; only a width change needs new pages.
    if (pages.clientWidth === laidOutAt) return;
    laidOutAt = pages.clientWidth;
    layout();
  });
  on(window, 'keydown', (e) => {
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
  });
}
