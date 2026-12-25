/* ============================================================
 * HKDSE 物理成績記錄（學生版・CMI）— Google Apps Script (Code.gs)
 * ------------------------------------------------------------
 * 只給物理科使用。請新建一份物理科 Google 試算表，
 * 不要綁定數學科試算表，也不要沿用數學科 Apps Script。
 *
 * 部署：
 *   1. 開一份新的 Google 試算表，名稱例如「HKDSE 物理成績」。
 *   2. 擴充功能 → Apps Script，刪掉預設內容，貼上本檔。
 *   3. 把下面 SYNC_KEY 改成你自己的物理科密鑰
 *      （須與 games/dse-phy/config.js 的 syncKey 一致）。
 *   4. 儲存。在編輯器選 setupSheets → 執行（首次要授權）。
 *   5. 部署 → 新增部署作業 → 類型「網頁應用程式」
 *        執行身分：我
 *        誰可以存取：任何人
 *   6. 複製 Web App URL（…/exec），貼到 config.js 的 webAppUrl。
 *
 * 每次改程式後：管理部署作業 → 編輯 → 新版本，URL 才會生效。
 * 專案裡只能有本檔（Code.gs）。
 *
 * 合約：
 *   POST Content-Type: text/plain;charset=utf-8
 *   ping        : { action|type: "ping", syncKey }
 *                 → { ok, authOk, pong, service, headerVersion }
 *   write       : { syncKey, record }
 *                 → { ok, duplicate?, attemptId, row }
 *   exportWrong : { action: "exportWrong", syncKey }
 *                 → { ok, students: [{student_id, student_name, class, wrong_questions}] }
 *   同一 attemptId 重送視為成功（duplicate:true），不新增列。
 *
 * 試算表工作表：
 *   成績     — 每次提交一列
 *   錯題     — 該次提交的每條錯題一列
 *   學生錯題 — 每位學生最新錯題聯集（供匯出 phy-wrong JSON）
 * ============================================================ */

var SYNC_KEY = 'PASTE_PHYSICS_SYNC_KEY_HERE'; // ← 改成物理科密鑰（前後端須一致）
var SHEET_MARKS = '成績';
var SHEET_WRONG = '錯題';
var SHEET_STUDENT = '學生錯題';
var HEADER_VERSION = 1;
var CACHE_TTL_SEC = 21600;
var SERVICE = 'dse-phy-sync';

var MARKS_HEADERS = [
  'attemptId', 'receivedAt', 'clientCreatedAt', 'appVersion', 'schemaVersion',
  'studentId', 'class', 'classNo', 'displayName',
  'year', 'paperId', 'paperName',
  'enteredCount', 'wrongCount', 'wrongQuestions',
  'itemsJson', 'rawPayload'
];
var WRONG_HEADERS = [
  'attemptId', 'receivedAt', 'studentId', 'class', 'classNo', 'displayName',
  'year', 'paperId', 'questionId'
];
var STUDENT_HEADERS = [
  'student_id', 'student_name', 'class', 'wrong_questions', 'updatedAt'
];

function doPost(e) {
  try {
    var payload;
    try {
      payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    } catch (err) {
      return json_({ ok: false, code: 'VALIDATION_ERROR', error: 'VALIDATION_ERROR', message: 'Invalid JSON body' });
    }
    return route_(payload);
  } catch (err) {
    return json_({ ok: false, code: 'SERVER_ERROR', error: 'SERVER_ERROR', message: String(err) });
  }
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'exportWrong' || p.action === 'ping') {
    return route_({ action: p.action, type: p.action, syncKey: p.syncKey || '' });
  }
  return json_({
    ok: true,
    service: SERVICE,
    headerVersion: HEADER_VERSION,
    sheets: [SHEET_MARKS, SHEET_WRONG, SHEET_STUDENT]
  });
}

function route_(payload) {
  var key = String(payload.syncKey || '');
  var action = String(payload.action || payload.type || '');
  if (action === 'ping') {
    return json_({
      ok: true,
      authOk: key === SYNC_KEY && SYNC_KEY.indexOf('PASTE_') < 0,
      pong: true,
      service: SERVICE,
      headerVersion: HEADER_VERSION
    });
  }
  if (SYNC_KEY.indexOf('PASTE_') >= 0) {
    return json_({ ok: false, code: 'AUTH_ERROR', error: 'AUTH_ERROR', message: 'SYNC_KEY is still a placeholder' });
  }
  if (key !== SYNC_KEY) {
    return json_({ ok: false, code: 'AUTH_ERROR', error: 'AUTH_ERROR', message: 'Invalid sync key' });
  }
  if (action === 'exportWrong') {
    return json_(exportWrong_());
  }
  return handleWrite_(payload);
}

function handleWrite_(payload) {
  var rec = payload.record;
  var v = validate_(rec);
  if (v) return json_({ ok: false, code: 'VALIDATION_ERROR', error: 'VALIDATION_ERROR', message: v });

  var attemptId = String(rec.attemptId);
  var cache = CacheService.getScriptCache();
  var cacheKey = 'phy_aid_' + attemptId;
  if (cache.get(cacheKey)) {
    return json_({ ok: true, duplicate: true, attemptId: attemptId });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return json_({ ok: false, code: 'LOCK_TIMEOUT', error: 'LOCK_TIMEOUT', message: 'Server busy, please retry' });
  }
  try {
    var sheet = ensureSheet_(SHEET_MARKS);
    var headers = ensureHeaders_(sheet, MARKS_HEADERS);
    var last = sheet.getLastRow();
    if (last >= 2) {
      var ids = sheet.getRange(2, 1, last - 1, 1).getValues();
      for (var i = ids.length - 1; i >= 0; i--) {
        if (String(ids[i][0]) === attemptId) {
          cache.put(cacheKey, '1', CACHE_TTL_SEC);
          return json_({ ok: true, duplicate: true, attemptId: attemptId, row: i + 2 });
        }
      }
    }

    var wrongIds = wrongIdsOf_(rec);
    rec.wrongQuestions = wrongIds;
    rec.wrongCount = wrongIds.length;
    var row = buildMarksRow_(headers, rec, wrongIds);
    sheet.appendRow(row);
    var rowIndex = sheet.getLastRow();
    appendWrongRows_(rec, wrongIds);
    rebuildStudentWrong_();
    cache.put(cacheKey, '1', CACHE_TTL_SEC);
    return json_({ ok: true, duplicate: false, attemptId: attemptId, row: rowIndex });
  } catch (err) {
    var code = String(err).indexOf('HEADER_EXTEND') >= 0 ? 'HEADER_EXTEND_ERROR' : 'SERVER_ERROR';
    return json_({ ok: false, code: code, error: code, message: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function validate_(rec) {
  if (!rec || typeof rec !== 'object') return 'Missing record';
  if (!rec.attemptId || !/^[0-9a-fA-F-]{36}$/.test(String(rec.attemptId))) return 'Invalid attemptId';
  var year = Number(rec.year);
  if (!(year >= 2012 && year <= 2025)) return 'Invalid year';
  var paperId = String(rec.paperId || '');
  if (paperId !== 'phy1a' && paperId !== 'phy1b' && paperId !== 'phy2') return 'Invalid paperId';
  var stu = rec.student || {};
  var studentId = String(stu.studentId || rec.studentId || '').trim();
  var cls = String(stu.class || stu.cls || rec.class || '').trim();
  var classNo = String(stu.classNo == null ? '' : stu.classNo).trim();
  if (!studentId) return 'Missing studentId';
  if (!cls) return 'Missing class';
  if (!classNo) return 'Missing classNo';
  if (!rec.items || !rec.items.length) return 'Missing items';
  return null;
}

function wrongIdsOf_(rec) {
  var out = [];
  var seen = {};
  (rec.items || []).forEach(function (it) {
    if (!it || !it.id) return;
    var wrong = false;
    if (it.type === 'mc') {
      if (it.w) {
        wrong = true;
      } else if (it.answer && it.a && String(it.a) !== String(it.answer)) {
        wrong = true;
      } else {
        wrong = false;
      }
    } else if (it.type === 'marks') {
      if (it.m === null || it.m === undefined || it.m === '') wrong = false;
      else wrong = Number(it.m) < Number(it.fullMarks);
    }
    if (wrong && !seen[it.id]) {
      seen[it.id] = 1;
      out.push(String(it.id));
    }
  });
  return out;
}

function identity_(rec) {
  var s = rec.student || {};
  return {
    studentId: String(s.studentId || rec.studentId || '').trim(),
    'class': String(s.class || s.cls || rec.class || '').trim(),
    classNo: String(s.classNo == null ? (rec.classNo || '') : s.classNo).trim(),
    displayName: String(s.displayName || s.studentName || rec.displayName || '').trim()
  };
}

function buildMarksRow_(headers, rec, wrongIds) {
  var idn = identity_(rec);
  var entered = 0;
  (rec.items || []).forEach(function (it) {
    if (!it) return;
    if (it.type === 'mc' && (it.a || it.w)) entered++;
    if (it.type === 'marks' && it.m !== null && it.m !== undefined && it.m !== '') entered++;
  });
  var map = {
    attemptId: String(rec.attemptId),
    receivedAt: new Date(),
    clientCreatedAt: rec.submittedAt || rec.createdAt || '',
    appVersion: rec.appVersion || '',
    schemaVersion: rec.schemaVersion || '',
    studentId: idn.studentId,
    'class': idn['class'],
    classNo: idn.classNo,
    displayName: idn.displayName,
    year: rec.year || '',
    paperId: rec.paperId || '',
    paperName: rec.paperName || '',
    enteredCount: entered,
    wrongCount: wrongIds.length,
    wrongQuestions: wrongIds.join('; '),
    itemsJson: JSON.stringify(rec.items || []),
    rawPayload: sanitize_(rec)
  };
  return headers.map(function (h) { return (h in map) ? map[h] : ''; });
}

function appendWrongRows_(rec, wrongIds) {
  if (!wrongIds.length) return;
  var sheet = ensureSheet_(SHEET_WRONG);
  ensureHeaders_(sheet, WRONG_HEADERS);
  var idn = identity_(rec);
  var now = new Date();
  var rows = wrongIds.map(function (qid) {
    return [String(rec.attemptId), now, idn.studentId, idn['class'], idn.classNo, idn.displayName, rec.year || '', rec.paperId || '', qid];
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, WRONG_HEADERS.length).setValues(rows);
}

function readMarksRows_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_MARKS);
  if (!sh) return [];
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  var h = values[0];
  var idx = {};
  for (var i = 0; i < h.length; i++) idx[String(h[i])] = i;
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (!row[idx.attemptId]) continue;
    rows.push({
      attemptId: String(row[idx.attemptId] || ''),
      receivedAt: row[idx.receivedAt],
      clientCreatedAt: row[idx.clientCreatedAt],
      studentId: String(row[idx.studentId] || ''),
      cls: String(row[idx['class']] || ''),
      classNo: String(row[idx.classNo] || ''),
      displayName: String(row[idx.displayName] || ''),
      year: Number(row[idx.year]) || 0,
      paperId: String(row[idx.paperId] || ''),
      wrongQuestions: splitIds_(row[idx.wrongQuestions])
    });
  }
  return rows;
}

function latestByStudentPaperYear_(rows) {
  var map = {};
  rows.forEach(function (r) {
    if (!r.studentId) return;
    var key = r.studentId + '|' + r.paperId + '|' + r.year;
    var prev = map[key];
    if (!prev || timeOf_(r) >= timeOf_(prev)) map[key] = r;
  });
  return Object.keys(map).map(function (k) { return map[k]; });
}

function timeOf_(r) {
  var t = r.receivedAt || r.clientCreatedAt;
  var n = t ? new Date(t).getTime() : 0;
  return isFinite(n) ? n : 0;
}

function aggregateStudents_(rows) {
  var latest = latestByStudentPaperYear_(rows);
  var students = {};
  var order = [];
  latest.forEach(function (r) {
    if (!students[r.studentId]) {
      students[r.studentId] = {
        student_id: r.studentId,
        student_name: r.displayName || '',
        'class': r.cls || '',
        wrong: [],
        set: {}
      };
      order.push(r.studentId);
    }
    var st = students[r.studentId];
    if (r.displayName && !st.student_name) st.student_name = r.displayName;
    if (r.cls && !st['class']) st['class'] = r.cls;
    (r.wrongQuestions || []).forEach(function (qid) {
      if (!st.set[qid]) {
        st.set[qid] = 1;
        st.wrong.push(qid);
      }
    });
  });
  order.sort();
  return order.map(function (sid) {
    var st = students[sid];
    return {
      student_id: st.student_id,
      student_name: st.student_name,
      'class': st['class'],
      wrong_questions: st.wrong
    };
  });
}

function rebuildStudentWrong_() {
  var list = aggregateStudents_(readMarksRows_());
  var sheet = ensureSheet_(SHEET_STUDENT);
  sheet.clear();
  sheet.getRange(1, 1, 1, STUDENT_HEADERS.length).setValues([STUDENT_HEADERS]);
  sheet.setFrozenRows(1);
  if (!list.length) return;
  var now = new Date();
  var body = list.map(function (s) {
    return [s.student_id, s.student_name, s['class'], (s.wrong_questions || []).join('; '), now];
  });
  sheet.getRange(2, 1, body.length, STUDENT_HEADERS.length).setValues(body);
}

function exportWrong_() {
  return {
    ok: true,
    note: 'physics marks export (Google Sheet)',
    subject: 'dse-phy',
    exportedAt: new Date().toISOString(),
    students: aggregateStudents_(readMarksRows_())
  };
}

function splitIds_(value) {
  if (value == null || value === '') return [];
  if (Object.prototype.toString.call(value) === '[object Array]') {
    var out = [];
    value.forEach(function (v) { out = out.concat(splitIds_(v)); });
    return out;
  }
  return String(value).split(/[;；,\n]/).map(function (t) { return t.trim(); }).filter(Boolean);
}

function sanitize_(rec) {
  var copy = {};
  Object.keys(rec || {}).forEach(function (k) {
    if (k === 'syncStatus' || k === 'syncedAt' || k === 'lastSyncError') return;
    copy[k] = rec[k];
  });
  return JSON.stringify(copy);
}

function ensureSheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  return sheet;
}

function ensureHeaders_(sheet, expected) {
  try {
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, expected.length).setValues([expected]);
      sheet.setFrozenRows(1);
      sheet.setFrozenColumns(1);
      return expected;
    }
    var width = Math.max(sheet.getLastColumn(), 1);
    var current = sheet.getRange(1, 1, 1, width).getValues()[0].map(String);
    var missing = expected.filter(function (h) { return current.indexOf(h) < 0; });
    if (missing.length > 0) {
      sheet.getRange(1, current.length + 1, 1, missing.length).setValues([missing]);
      current = current.concat(missing);
    }
    return current;
  } catch (err) {
    throw new Error('HEADER_EXTEND: ' + err);
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function setupSheets() {
  ensureHeaders_(ensureSheet_(SHEET_MARKS), MARKS_HEADERS);
  ensureHeaders_(ensureSheet_(SHEET_WRONG), WRONG_HEADERS);
  rebuildStudentWrong_();
}

function pingTest() {
  var out = doPost({ postData: { contents: JSON.stringify({ action: 'ping', syncKey: SYNC_KEY }) } });
  Logger.log(out.getContent());
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('物理成績')
    .addItem('重建「學生錯題」', 'rebuildStudentWrong_')
    .addItem('設定工作表', 'setupSheets')
    .addToUi();
}

function onInstall() {
  onOpen();
}
