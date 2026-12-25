# HKDSE 物理成績記錄（學生版・CMI）

學生在手機填班別、學號，選卷一甲部／卷一乙部／卷二和年份，自行輸入成績。提交後先存在瀏覽器，再同步到**物理科專用** Google Sheet。

本 App 只支援 CMI。選擇題會對照官方答案自動判斷對錯；沒有官方答案的題（已刪題，以及 2012–2014 卷二丁部）請用「標為錯」。

## 學生用法

1. 開啟 https://dssfgs.github.io/steam-game/?game=dse-phy  
   或直接開啟 `games/dse-phy/index.html`。
2. 填班別、學號（姓名可留空）。學生編號會組成例如 `6A-01`。
3. 選試卷和年份（2012–2025）。
4. 輸入成績：
   - 選擇題（卷一甲部；卷二各部 s.1–s.8）：選 A–D，系統會對照官方答案自動批改。沒有官方答案的題請剔「標為錯」。
   - 結構題（卷一乙部；卷二各部 s.9）：輸入得分。低於滿分視為錯題；留空代表未輸入，不算錯。
5. 按「提交本卷」。

老師尚未設定同步時，成績仍會存在本機並排隊，不會連到數學科試算表。

## 老師：建立物理科 Google Sheet 並部署 Apps Script

請用老師自己的 Google 帳戶操作。不要使用數學科試算表、數學科 Apps Script URL 或數學科 sync key。

1. 開 [Google 試算表](https://sheets.google.com)，新增空白試算表，命名例如「HKDSE 物理成績」。
2. 選單 **擴充功能 → Apps Script**。
3. 刪除編輯器內預設程式，把本資料夾 `Code.gs` 全部貼上，儲存。
4. 把檔案頂部的  
   `var SYNC_KEY = 'PASTE_PHYSICS_SYNC_KEY_HERE';`  
   改成你自己的物理科密鑰（不要用數學科密鑰）。
5. 在編輯器上方函數選單選 `setupSheets`，按執行。首次會要求授權，請允許這個指令碼存取**這份物理科試算表**。
6. 右上角 **部署 → 新增部署作業**。類型選 **網頁應用程式**：
   - 執行身分：**我**
   - 誰可以存取：**任何人**
7. 授權後複製 **網頁應用程式 URL**（以 `/exec` 結尾）。
8. 打開 `games/dse-phy/config.js`，把兩個佔位字串換成：
   - `webAppUrl`：剛才的 `/exec` URL
   - `syncKey`：與 `Code.gs` 相同的物理科密鑰
9. 儲存並更新 GitHub Pages 後，請學生重新整理頁面。老師也可在 App 底部「老師匯出」暫時覆寫這部瀏覽器的設定，方便測試。

之後若修改 `Code.gs`：Apps Script **部署 → 管理部署作業 → 編輯 → 版本選「新版本」**。

### 試算表版面（Apps Script 會自動建立）

**工作表「成績」**（每次提交一列）

| 欄 | 意思 |
|---|---|
| attemptId | 提交編號，重試不會重複列 |
| receivedAt | 伺服器收到時間 |
| clientCreatedAt | 學生提交時間 |
| appVersion / schemaVersion | App 版本 |
| studentId | 例如 `6A-01` |
| class | 班別 |
| classNo | 學號 |
| displayName | 姓名（可空） |
| year | 試卷年份 |
| paperId | `phy1a` / `phy1b` / `phy2` |
| paperName | 卷一甲部 / 卷一乙部 / 卷二 |
| enteredCount | 已填題數 |
| wrongCount | 錯題數 |
| wrongQuestions | 錯題 ID，以 `; ` 分隔 |
| itemsJson | 逐題作答 JSON |
| rawPayload | 完整提交 JSON |

**工作表「錯題」**（該次提交每條錯題一列）

`attemptId, receivedAt, studentId, class, classNo, displayName, year, paperId, questionId`

**工作表「學生錯題」**（每位學生一列，供錯題簿使用）

`student_id, student_name, class, wrong_questions, updatedAt`

同一學生、同一卷、同一年以**最新一次提交**為準；再把卷一甲部、卷一乙部、卷二的錯題合併。

錯題規則：

- 選擇題：所選 A–D 與官方答案不符即算錯；剔了「標為錯」也算錯。沒有官方答案的題（已刪題，以及 2012–2014 卷二丁部）只計「標為錯」。
- 結構題：已輸入且得分低於滿分才算錯。留空不算錯。

## 老師：匯出 phy-wrong JSON

錯題簿匯入格式：

```json
{"students":[{"student_id":"6A-01","student_name":"","class":"6A","wrong_questions":["DSE-2012 PHY1A Q01"]}]}
```

三種做法，擇一即可：

1. **App 老師頁**：開啟 `games/dse-phy/index.html?teacher=1`，輸入物理科密鑰，按「從 Google Sheet 下載」，得到 `phy-wrong-all.json`。
2. **瀏覽器直接開匯出網址**（部署完成後）：  
   `WEB_APP_URL?action=exportWrong&syncKey=你的物理科密鑰`  
   把回應存成 `phy-wrong-all.json`。
3. **下載 CSV**：在試算表開啟「學生錯題」或「成績」→ 檔案 → 下載 → CSV，然後：
   ```bash
   python tools/csv_to_phy_wrong.py 學生錯題.csv -o phy-wrong-all.json
   ```

把 `phy-wrong-all.json`（或 `phy-wrong-*.json`）交給原本的錯題簿流程。本倉庫附有相同的橋接腳本：

```bash
python tools/json_to_errors_xlsx.py phy-wrong-all.json
```

老師原本電腦上的 `import-marks.bat` / `tools/json_to_errors_xlsx.py` 亦可直接讀這個 JSON。

## 題目覆蓋

題目 ID 與離線版 `data.js` 完全相同：

- `DSE-YYYY PHY1A Qnn`
- `DSE-YYYY PHY1B Qnn`
- `DSE-YYYY PHY2 Qsnn`（例如 `DSE-2012 PHY2 Q101` 即 1.1；結構題通常是 `Qs09`）

```bash
python tools/check_app_coverage.py
```

預期：1A 468、1B 144、卷二 504；年份 2012–2025，包括 2022 卷二。
