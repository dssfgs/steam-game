#!/usr/bin/env python3
"""Merge physics marks-app export JSON files into data/errors.xlsx.

This copy is included so the teacher can convert phy-wrong-*.json from the
student physics app / Google Sheet into the 錯題簿 bridge spreadsheet.
The teacher's existing local 錯題簿 folder already has the same script.

Usage examples (run from the project folder):
  python tools/json_to_errors_xlsx.py phy-wrong-1a.json phy-wrong-1b.json phy-wrong-2.json
  python tools/json_to_errors_xlsx.py --scan                 # marks-export/ and Downloads
  python tools/json_to_errors_xlsx.py --dir "D:/exports"     # every phy-wrong-*.json there
  python tools/json_to_errors_xlsx.py --template             # clean empty errors.xlsx

Wrong questions are merged per student (union, de-duplicated, stable order:
first-seen order across the files in the order given).  The previous
data/errors.xlsx is backed up to data/backups/ before it is replaced.

Export formats understood:
  {"students": [{"student_id", "student_name", "class", "wrong_questions": [...]}]}
  {"records":  [...]}   and a bare list of student objects.
"""
from __future__ import annotations

import argparse
import datetime as _dt
import glob
import json
import os
import re
import shutil
import sys
from pathlib import Path

try:
    import openpyxl
except ImportError:  # pragma: no cover
    raise SystemExit("需要 openpyxl：請先執行 install.bat（pip install openpyxl）")

ROOT = Path(__file__).resolve().parent.parent
ID_RE = re.compile(r"^DSE-(\d{4}) PHY(1A|1B|2) Q\d+$")
PATTERN = "phy-wrong-*.json"


def split_ids(value) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        return [t.strip() for t in re.split(r"[;；,\n]", value) if t.strip()]
    if isinstance(value, list):
        out: list[str] = []
        for v in value:
            out.extend(split_ids(v) if isinstance(v, str) else [str(v).strip()])
        return out
    return [str(value).strip()]


def load_export(path: Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if isinstance(data, dict):
        students = data.get("students") or data.get("records") or []
    elif isinstance(data, list):
        students = data
    else:
        students = []
    if not isinstance(students, list):
        raise ValueError(f"{path}: students 不是列表")
    return students


def downloads_dir() -> Path:
    home = Path.home()
    for cand in (home / "Downloads", home / "下載"):
        if cand.is_dir():
            return cand
    return home / "Downloads"


def scan_files(extra_dirs: list[str]) -> list[Path]:
    dirs = [ROOT / "marks-export", downloads_dir()] + [Path(d) for d in extra_dirs]
    found: dict[str, Path] = {}
    for d in dirs:
        if not d.is_dir():
            continue
        for f in sorted(d.glob(PATTERN)):
            # keep the newest copy when the same file name is in several folders
            key = f.name.lower()
            if key not in found or f.stat().st_mtime > found[key].stat().st_mtime:
                found[key] = f
    return sorted(found.values(), key=lambda p: (p.stat().st_mtime, p.name))


def bank_ids() -> set[str]:
    bank = ROOT / "source" / "exam-cmi.tex"
    if not bank.exists():
        return set()
    return set(re.findall(r"\((DSE-\d{4} PHY(?:1A|1B|2) Q\d+)\)", bank.read_text(encoding="utf-8")))


def sort_key(tok: str):
    m = ID_RE.match(tok)
    if not m:
        return (9999, 9, tok)
    order = {"1A": 0, "1B": 1, "2": 2}[m.group(2)]
    return (int(m.group(1)), order, tok)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("inputs", nargs="*", help="匯出 JSON 檔（可多個）")
    ap.add_argument("--scan", action="store_true", help=f"自動尋找 marks-export/ 及「下載」內的 {PATTERN}")
    ap.add_argument("--dir", action="append", default=[], help=f"額外資料夾，匯入其中所有 {PATTERN}")
    ap.add_argument("-o", "--output", default=str(ROOT / "data" / "errors.xlsx"))
    ap.add_argument("--template", action="store_true", help="寫出只有標題列的空白 errors.xlsx")
    ap.add_argument("--sort", action="store_true", help="按年份／卷別排序錯題（預設保留首次出現次序）")
    ap.add_argument("--keep-unknown", action="store_true", help="保留題庫沒有的 ID（預設略過並列出）")
    args = ap.parse_args()

    out = Path(args.output)
    if not out.is_absolute():
        out = ROOT / out

    def backup() -> None:
        if out.exists():
            bdir = out.parent / "backups"
            bdir.mkdir(parents=True, exist_ok=True)
            stamp = _dt.datetime.now().strftime("%Y%m%d-%H%M%S")
            shutil.copy2(out, bdir / f"{out.stem}-{stamp}{out.suffix}")

    if args.template:
        backup()
        wb = openpyxl.Workbook(); ws = wb.active; ws.title = "errors"
        ws.append(["student_id", "student_name", "class", "wrong_questions"])
        out.parent.mkdir(parents=True, exist_ok=True); wb.save(out)
        print("wrote empty template", out)
        return 0

    files: list[Path] = []
    for item in args.inputs:
        p = Path(item)
        if p.is_dir():
            files.extend(sorted(p.glob(PATTERN)))
        else:
            hits = [Path(h) for h in glob.glob(item)] or [p]
            files.extend(hits)
    if args.scan or args.dir:
        files.extend(scan_files(args.dir))
    # de-duplicate paths, keep order
    seen: set[str] = set(); uniq: list[Path] = []
    for f in files:
        k = str(f.resolve()).lower()
        if k not in seen:
            seen.add(k); uniq.append(f)
    files = uniq
    if not files:
        print(f"找不到匯出檔。請把 phy-wrong-1a.json / phy-wrong-1b.json / phy-wrong-2.json 放在 {ROOT / 'marks-export'} 或 {downloads_dir()}，或直接指定檔案。")
        return 2
    missing = [f for f in files if not f.exists()]
    if missing:
        print("找不到：", ", ".join(str(m) for m in missing)); return 2

    known = bank_ids()
    students: dict[str, dict] = {}
    order: list[str] = []
    unknown: dict[str, int] = {}
    for f in files:
        rows = load_export(f)
        n_wrong = 0
        for s in rows:
            sid = str(s.get("student_id") or s.get("id") or "").strip()
            if not sid:
                continue
            if sid not in students:
                students[sid] = {"student_id": sid, "student_name": "", "class": "", "wrong": [], "set": set()}
                order.append(sid)
            st = students[sid]
            name = str(s.get("student_name") or s.get("name") or "").strip()
            cls = str(s.get("class") or "").strip()
            if name and not st["student_name"]:
                st["student_name"] = name
            if cls and not st["class"]:
                st["class"] = cls
            for tok in split_ids(s.get("wrong_questions") if "wrong_questions" in s else s.get("wrongIds")):
                if known and tok not in known and not args.keep_unknown:
                    unknown[tok] = unknown.get(tok, 0) + 1
                    continue
                if tok not in st["set"]:
                    st["set"].add(tok); st["wrong"].append(tok); n_wrong += 1
        print(f"read {f}  students={len(rows)}  new wrong entries={n_wrong}")

    wb = openpyxl.Workbook(); ws = wb.active; ws.title = "errors"
    ws.append(["student_id", "student_name", "class", "wrong_questions"])
    total = 0
    for sid in order:
        st = students[sid]
        wrong = sorted(st["wrong"], key=sort_key) if args.sort else st["wrong"]
        total += len(wrong)
        ws.append([sid, st["student_name"], st["class"], "; ".join(wrong)])
    for col, w in zip("ABCD", (14, 18, 10, 120)):
        ws.column_dimensions[col].width = w
    backup()
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp.xlsx")
    wb.save(tmp); os.replace(tmp, out)
    print(f"wrote {out}  students={len(order)}  wrong entries={total}  from {len(files)} file(s)")
    if unknown:
        print("略過題庫沒有的 ID：", "; ".join(f"{k} x{v}" for k, v in sorted(unknown.items())))
    return 0


if __name__ == "__main__":
    sys.exit(main())
