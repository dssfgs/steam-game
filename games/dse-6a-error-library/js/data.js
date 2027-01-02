/* Year and grade helpers shared by the bookshelf page and the 3D hall. */

/** Catalog year keys are 4 digits, optionally plus S (school mock), e.g. 2026S. */
export function isYearKey(year) {
  return /^\d{4}S?$/.test(String(year));
}

/** Numeric year ascending; 2026S sits immediately after 2026. */
export function compareYearKeys(a, b) {
  const key = (y) => {
    const m = String(y).match(/^(\d{4})(S)?$/);
    if (!m) return 1e9;
    return Number(m[1]) + (m[2] ? 0.5 : 0);
  };
  return key(a) - key(b);
}

/** Short spine / ribbon label. Never spell "2026S" vertically. */
export function yearShortName(year) {
  return String(year) === '2026S' ? '校本' : String(year);
}

/** Compact corridor-board label (fits the year column). */
export function yearBoardLabel(year) {
  return String(year) === '2026S' ? '2026校本' : String(year);
}

/** Cover, plates, HUD, tooltips. */
export function yearDisplayName(year) {
  return String(year) === '2026S' ? '2026 校本一試' : String(year);
}

/** Floor-sheet / 總表 title. */
export function yearFloorTitle(year) {
  const y = String(year);
  return y === '2026S' ? '2026 校本一試' : `DSE ${y} 錯題`;
}

/** Class-median representative grade per exam year (same year → same colour for all). */
export const YEAR_GRADES = {
  '2012': '3',
  '2013': '4',
  '2014': '5',
  '2015': '4',
  '2018': '4',
  '2019': '4',
  '2020': '4',
  '2021': '5',
  '2022': '4',
  '2023': '4',
  '2024': '4',
  '2025': '4',
  '2026': '4',
  '2026S': '3',
};

/** One colour per grade, cool to warm, used on books, charts and the corridor alike. */
export const LEVEL_COLORS = {
  '5**': '#ffc93c', // gold
  '5*': '#ff9a5a',  // orange
  '5': '#a8cf52',   // lime
  '4': '#48bdb0',   // teal
  '3': '#6ea9e6',   // blue
  '2': '#b898dc',   // violet
  '1': '#a3abb3',   // grey
};
export const LEVEL_FALLBACK = '#d6c4a0'; // undyed cloth: no grade recorded
export const LEVEL_LABELS = {
  '5**': '5**',
  '5*': '5*',
  '5': '5',
  '4': '4',
  '3': '3',
  '2': '2',
  '1': '1',
};

export function colorForGrade(grade) {
  if (grade == null || grade === '' || grade === 'unknown') return LEVEL_FALLBACK;
  return LEVEL_COLORS[String(grade)] || LEVEL_FALLBACK;
}

export function gradeForYear(year) {
  const key = String(year);
  if (!(key in YEAR_GRADES)) return null;
  return YEAR_GRADES[key];
}

export function colorForYear(year) {
  const g = gradeForYear(year);
  if (g === null && String(year) in YEAR_GRADES) return LEVEL_FALLBACK; // explicitly unknown
  if (g == null) return LEVEL_FALLBACK;
  return colorForGrade(g);
}

/** Optional per-student table (shipped for future use; wall colour uses year medians). */
let gradeTable = null;
export function setGradeTable(data) {
  gradeTable = data && typeof data === 'object' ? data : null;
}
export function getGradeTable() {
  return gradeTable;
}
export function gradeOf(studentId, year) {
  if (!gradeTable) return null;
  const sid = String(studentId).padStart(2, '0');
  const row = gradeTable[sid];
  if (!row?.years) return null;
  const g = row.years[String(year)];
  return g == null ? null : String(g);
}

export const GRADE_RANK = { '5**': 7, '5*': 6, '5': 5, '4': 4, '3': 3, '2': 2, '1': 1 };

export function studentRow(studentId) {
  if (!gradeTable) return null;
  const sid = String(studentId).padStart(2, '0');
  return gradeTable[sid] || null;
}

export function yearDetailOf(studentId, year) {
  const row = studentRow(studentId);
  if (!row) return null;
  const y = String(year);
  return row.yearDetails?.[y] || null;
}

/** Comparable 0–1 score from a yearDetails string, or null if unknown.
 *  Prefers combined marks like (168/179); falls back to PII% / PI% estimates.
 */
export function detailScore(detail) {
  if (detail == null || detail === '') return null;
  const s = String(detail);
  const frac = s.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (frac) {
    const den = Number(frac[2]);
    if (den > 0) return Number(frac[1]) / den;
  }
  const pii = s.match(/PII\s*(\d+(?:\.\d+)?)%/i);
  if (pii) return Number(pii[1]) / 100;
  const pi = s.match(/PI\s*(\d+(?:\.\d+)?)%/i);
  if (pi) return Number(pi[1]) / 100;
  return null;
}

/** Class roster + median + counts for one exam year.
 *  Order: higher grade first, then higher marks within the same grade
 *  (so a 5** with 177 ranks above a 5** with 168). ID is only a last tie-break.
 */
export function yearResults(year) {
  const y = String(year);
  const median = gradeForYear(y);
  const roster = [];
  const counts = {};
  if (gradeTable) {
    for (const [sid, row] of Object.entries(gradeTable)) {
      const g = row?.years?.[y];
      if (g == null || g === '') continue;
      const grade = String(g);
      counts[grade] = (counts[grade] || 0) + 1;
      const id = String(sid).padStart(2, '0');
      const detail = row.yearDetails?.[y] || null;
      roster.push({
        id,
        name: row.name || `#${id}`,
        grade,
        detail,
        score: detailScore(detail),
        pred: row.pred || null,
        mean: row.mean ?? null,
      });
    }
  }
  roster.sort((a, b) => {
    const ra = GRADE_RANK[a.grade] || 0;
    const rb = GRADE_RANK[b.grade] || 0;
    if (rb !== ra) return rb - ra;
    const sa = a.score, sb = b.score;
    if (sa != null && sb != null && sa !== sb) return sb - sa;
    if (sa != null && sb == null) return -1;
    if (sa == null && sb != null) return 1;
    return a.id.localeCompare(b.id);
  });
  return { year: y, median, roster, counts, n: roster.length };
}

export const BASE_YEAR_ORDER = ['2012', '2013', '2014', '2015', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026', '2026S'];

/** Collect every year from grades table + catalog items + known YEAR_GRADES. */
export function collectAllYears(catalog, grades) {
  const set = new Set(BASE_YEAR_ORDER);
  for (const y of Object.keys(YEAR_GRADES || {})) set.add(String(y));
  const items = catalog?.items || (Array.isArray(catalog) ? catalog : []);
  for (const it of items) {
    if (it?.year != null && String(it.year).trim()) set.add(String(it.year));
  }
  if (grades && typeof grades === 'object') {
    for (const row of Object.values(grades)) {
      for (const y of Object.keys(row?.years || {})) set.add(String(y));
      for (const y of Object.keys(row?.yearDetails || {})) set.add(String(y));
    }
  }
  return [...set].filter((y) => isYearKey(y)).sort(compareYearKeys);
}

export function bookId(item) {
  return `${item.class}-${item.student_id}-${item.year}`;
}

export function pdfUrl(item) {
  return `library/${item.path}`;
}
