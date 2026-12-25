# HKDSE 數學 M2 成績記錄（學生版・CMI／EMI）

學生在手機填班別、學號，選 CMI 或 EMI，再選年份，自行輸入結構題得分。提交後存在瀏覽器。

本 App 同時支援 CMI 與 EMI。題目編號相同，格式為 `DSE-YYYY M2 Qnn`。M2 是結構題卷：得分低於滿分視為錯題；留空代表未輸入，不算錯。沒有選擇題自動批改。

M2 Google Sheet、Apps Script 與 sync key 尚未建立。`config.js` 只放佔位字串。成績留在本機，不會連到物理科或數學科試算表。

## 學生用法

1. 合併後開啟 https://dssfgs.github.io/steam-game/?game=dse-m2  
   或直接開啟 `games/dse-m2/index.html`。
2. 填班別、學號（姓名可留空）。學生編號會組成例如 `6A-01`。
3. 選 CMI 中文卷或 EMI English paper。
4. 選年份（2012–2026）。
5. 輸入每題得分。低於滿分視為錯題；留空不算錯。
6. 按「提交本卷」。

## 老師：匯出 m2-wrong JSON

開啟 `games/dse-m2/index.html?teacher=1`，匯出本機紀錄，得到 `m2-wrong.json`。

本機 M2 匯入流程讀這個檔：

```json
{"students":[{"student_id":"6A-01","student_name":"","class":"6A","wrong_questions":["DSE-2012 M2 Q01"]}]}
```

檔名必須是 `m2-wrong.json`，供本機 M2 匯入流程讀取。

## 之後才設定雲端同步

請另建 M2 專用 Google Sheet、Apps Script 與 sync key。不要使用：

- 物理科試算表、物理科 Apps Script URL、物理科 sync key
- 數學科試算表、數學科 Apps Script URL、數學科 sync key

部署完成前，請保持 `config.js` 的佔位字串。

本資料夾附有尚未部署的 `Code.gs` 範本，`SYNC_KEY` 仍是 `PASTE_M2_SYNC_KEY_HERE`。現階段不要建立試算表，也不要部署 Apps Script。

## 題目覆蓋

題目 ID 與離線版 `data.js` 完全相同，共 187 題，年份 2012–2026。全部是結構題。
