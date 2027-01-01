/* Which questions a student has redone, kept on this device only. */

const key = (sid, year) => `dse6a-progress:${sid}:${year}`;

export function loadProgress(sid, year) {
  const saved = JSON.parse(localStorage.getItem(key(sid, year)) || 'null');
  return saved || { done: [], total: 0, page: 1, at: 0 };
}

export function saveProgress(sid, year, changes) {
  const next = { ...loadProgress(sid, year), ...changes, at: Date.now() };
  localStorage.setItem(key(sid, year), JSON.stringify(next));
  return next;
}
