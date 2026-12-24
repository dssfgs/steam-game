#!/usr/bin/env python3
"""Turn a physics Google Sheet CSV export into phy-wrong JSON.

The Apps Script writes three tabs. Export either:
  - 「學生錯題」 (already one row per student), or
  - 「成績」 (one row per submission; latest paper+year per student is kept)

Output format (same as the offline marks apps):
  {"students":[{"student_id","student_name","class","wrong_questions":[IDs]}]}

Examples:
  python tools/csv_to_phy_wrong.py 學生錯題.csv -o phy-wrong-all.json
  python tools/csv_to_phy_wrong.py 成績.csv -o phy-wrong-all.json
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from datetime import datetime
from pathlib import Path


def split_ids(value: str) -> list[str]:
    if not value:
        return []
    out: list[str] = []
    for tok in str(value).replace("；", ";").replace(",", ";").replace("\n", ";").split(";"):
        tok = tok.strip()
        if tok:
            out.append(tok)
    return out


def parse_time(value: str) -> float:
    text = (value or "").strip()
    if not text:
        return 0.0
    for fmt in (
        "%Y-%m-%dT%H:%M:%S.%fZ",
        "%Y-%m-%dT%H:%M:%SZ",
        "%Y-%m-%d %H:%M:%S",
        "%Y/%m/%d %H:%M:%S",
        "%m/%d/%Y %H:%M:%S",
    ):
        try:
            return datetime.strptime(text.replace("+00:00", "Z"), fmt).timestamp()
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0.0


def read_rows(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def from_student_sheet(rows: list[dict]) -> list[dict]:
    students = []
    for row in rows:
        sid = (row.get("student_id") or row.get("studentId") or "").strip()
        if not sid:
            continue
        students.append(
            {
                "student_id": sid,
                "student_name": (row.get("student_name") or row.get("displayName") or "").strip(),
                "class": (row.get("class") or "").strip(),
                "wrong_questions": split_ids(row.get("wrong_questions") or row.get("wrongQuestions") or ""),
            }
        )
    return students


def from_marks_sheet(rows: list[dict]) -> list[dict]:
    latest: dict[str, dict] = {}
    for row in rows:
        sid = (row.get("studentId") or row.get("student_id") or "").strip()
        if not sid:
            continue
        key = f"{sid}|{row.get('paperId','')}|{row.get('year','')}"
        prev = latest.get(key)
        t = parse_time(row.get("receivedAt") or row.get("clientCreatedAt") or "")
        if prev is None or t >= prev["_t"]:
            latest[key] = {**row, "_t": t, "_sid": sid}
    students: dict[str, dict] = {}
    order: list[str] = []
    for row in latest.values():
        sid = row["_sid"]
        if sid not in students:
            students[sid] = {
                "student_id": sid,
                "student_name": (row.get("displayName") or "").strip(),
                "class": (row.get("class") or "").strip(),
                "wrong": [],
                "set": set(),
            }
            order.append(sid)
        st = students[sid]
        name = (row.get("displayName") or "").strip()
        cls = (row.get("class") or "").strip()
        if name and not st["student_name"]:
            st["student_name"] = name
        if cls and not st["class"]:
            st["class"] = cls
        for qid in split_ids(row.get("wrongQuestions") or ""):
            if qid not in st["set"]:
                st["set"].add(qid)
                st["wrong"].append(qid)
    order.sort()
    return [
        {
            "student_id": students[sid]["student_id"],
            "student_name": students[sid]["student_name"],
            "class": students[sid]["class"],
            "wrong_questions": students[sid]["wrong"],
        }
        for sid in order
    ]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv_path", help="從 Google 試算表下載的 CSV（學生錯題 或 成績）")
    ap.add_argument("-o", "--output", default="phy-wrong-all.json")
    args = ap.parse_args()
    path = Path(args.csv_path)
    rows = read_rows(path)
    if not rows:
        print("CSV 沒有資料列", file=sys.stderr)
        return 2
    headers = set(rows[0].keys())
    if "student_id" in headers and "wrong_questions" in headers:
        students = from_student_sheet(rows)
    elif "studentId" in headers and "wrongQuestions" in headers:
        students = from_marks_sheet(rows)
    else:
        print("無法辨識 CSV 欄位。需要「學生錯題」或「成績」工作表的標題列。", file=sys.stderr)
        print("見到的欄位：", ", ".join(rows[0].keys()), file=sys.stderr)
        return 2
    payload = {
        "note": "physics marks export (sheet csv)",
        "subject": "dse-phy",
        "students": students,
    }
    out = Path(args.output)
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {out}  students={len(students)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
