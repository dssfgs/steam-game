# 6A 錯題書架

靜態網站：學生揀學號，喺自己嘅書架攞錯題簿，逐題重做。另有 Three.js 三維「貓貓走廊」。

## 目錄

```
index.html            # 入口：櫃桶 → 書架／成績／全班一覽／閱讀器
shelf.css             # 入口頁樣式
hall.html             # 貓貓走廊（三維；?sid=07 以學生身份入，冇 sid 就係教師）
catalog.json          # 個人 PDF 目錄（由拆冊腳本產生）
data/                 # 每年等級
library/6A/{student_id}/{year}.pdf
js/
  shelf.js            # 入口頁各畫面同路由
  reader.js           # 全螢幕閱讀器：題目目錄、做完剔號、縮放
  progress.js         # 做完邊題、睇到邊頁（只存喺本機 localStorage）
  pdf-reader.js       # pdf.js 載入、讀題號、畫頁
  shelf-cat.js        # 書架上面嘅三維貓：行位、跳去書、閒逛
  data.js, fur.js, cat.js   # 兩個頁面共用：年份／等級／等級顏色、貓毛色、貓嘅行為
  michi/              # 貓嘅身體、毛同步姿，改自 Michi-Neko（MIT，見 LICENSE）
  app.js, world.js, books.js   # 貓貓走廊
```

改咗 js 或 css 之後，要同步更新 `index.html` 同 `hall.html` 入面嘅 `?v=`。

## 本機執行

必須用 HTTP 伺服器（ES modules + `fetch`），唔好直接開 `file://`。

```bash
python3 -m http.server 8765
```

瀏覽器開：<http://127.0.0.1:8765/>

## 網址

| 網址 | 畫面 |
| --- | --- |
| `#/` | 揀學號 |
| `#/07` | 07 號書架 |
| `#/07/marks` | 07 號成績 |
| `#/07/2024` | 打開 07 號 2024 錯題簿 |
| `#/teacher` | 全班一覽 |
| `#/teacher/07/2024` | 教師睇 07 號 2024（唔會記錄進度） |

閱讀器嘅題目目錄係由 PDF 每頁印住嘅出處讀出嚟，例如 `(DSE-2024 PI Q10)`。新 PDF 要保留呢個格式。

## 書架隻貓同書色

- 撳書：貓跳過去，封面揭開，再入閱讀器。再撳一次即刻開，唔使等。
- 貓會跟滑鼠同方向鍵行，冇人理就自己閒逛，撳佢可以摸。坐低耐咗會洗面、伸懶腰、打喊露、趴低。
- 部機畫得慢，貓會自動減毛層，動作照樣順。
- 冇 WebGL 就用平面貓，撳書直接開。開咗「減少動態效果」就冇跳躍動畫。
- 書色跟等級，喺 `data.js` 嘅 `LEVEL_COLORS` 改，成績表、全班一覽同走廊會一齊變。冇等級嘅書係素色。

## 貓貓走廊操作

- **WASD／箭咀**或者撳地板行；撳貓可以摸佢。
- 左牆年份總表睇排名，右牆撳書開錯題簿。
- 右上角「學號」返書架。
- `?still=1` 凍結貓動作（除錯）。

## 資料更新

個人 PDF 同目錄來源：

- `/workspace/exports/dse-library-personal/library/`
- `/workspace/exports/dse-library-personal/catalog.json`

拆冊腳本：`../scripts/split_class_year_pdfs.py`（由全班 `class-correction-YYYY.pdf` 按 `Student No.` 切開）。

更新後重新 copy／確認 symlink，再把新 `catalog.json` 放到 `web/`：

```bash
cp /workspace/exports/dse-library-personal/catalog.json /workspace/dse-personal-library/web/catalog.json
# library 已係 symlink，一般唔使再 copy
```

## 部署（未執行）

適合 Cloudflare Pages / Vercel 靜態托管：上傳整個 `web/`（注意 `library/` 要係真實檔案，唔好得一個斷咗嘅 symlink）。部署前可：

```bash
rsync -a --copy-links /workspace/dse-personal-library/web/ /tmp/dse-library-dist/
# 然後把 /tmp/dse-library-dist 交畀 Pages
```

## 已知限制／stub

- 走廊無貓咪跟隨／訪客留言／展覽館等 hyeok 原站互動（刻意精簡）。
- 無登入帳密；學號閘口係前端篩選，唔係保安。
- 姓名欄而家空白（來源 `errors.xlsx` 刻意唔印名）。
- 走廊入面，某年無人有錯題時該層顯示「空」。
- 走廊入面嘅 PDF 用瀏覽器內置 viewer（iframe）；入口頁用 pdf.js。
