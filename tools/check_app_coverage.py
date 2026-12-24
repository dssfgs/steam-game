#!/usr/bin/env python3
"""Check that the student physics marks app lists exactly the supplied IDs.

This repo does not include the original exam-cmi.tex bank. Coverage is verified
against the copied data-1a.js / data-1b.js / data-2.js files, which keep every
question ID from the offline teacher apps.

Expected: 1A 468, 1B 144, Paper 2 504; years 2012–2025 including 2022 Paper 2.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "games" / "dse-phy"
EXPECTED = {
    "1a": {"paper": "1A", "count": 468, "mc": 468, "marks": 0, "id_re": re.compile(r"^DSE-\d{4} PHY1A Q\d{2}$")},
    "1b": {"paper": "1B", "count": 144, "mc": 0, "marks": 144, "id_re": re.compile(r"^DSE-\d{4} PHY1B Q\d{2}$")},
    "2": {"paper": "2", "count": 504, "mc": 448, "marks": 56, "id_re": re.compile(r"^DSE-\d{4} PHY2 Q\d{3}$")},
}
YEARS = list(range(2012, 2026))


def load_cfg(path: Path) -> dict:
    s = path.read_text(encoding="utf-8")
    return json.loads(s[s.index("{") : s.rindex("}") + 1])


def main() -> int:
    ok = True
    all_ids: list[str] = []
    for app, spec in EXPECTED.items():
        path = APP / f"data-{app}.js"
        if not path.exists():
            print(f"{app}: missing {path}")
            return 1
        cfg = load_cfg(path)
        items = [it for p in cfg["papers"] for it in p["items"]]
        ids = [it["id"] for it in items]
        years = sorted({p["year"] for p in cfg["papers"]})
        dup = len(ids) - len(set(ids))
        bad_id = [i for i in ids if not spec["id_re"].match(i)]
        year_mismatch = [
            it["id"]
            for p in cfg["papers"]
            for it in p["items"]
            if not it["id"].startswith(f"DSE-{p['year']} ")
        ]
        mc = sum(1 for it in items if it["type"] == "mc")
        marks = sum(1 for it in items if it["type"] == "marks")
        invented = [it["id"] for it in items if it["type"] == "mc" and it.get("answer") not in (None, "")]
        missing_answer_flag = bool(cfg.get("answersMissing")) if spec["mc"] else False
        type_bad = []
        for p in cfg["papers"]:
            for it in p["items"]:
                if app == "1a" and it["type"] != "mc":
                    type_bad.append(it["id"])
                elif app == "1b" and it["type"] != "marks":
                    type_bad.append(it["id"])
                elif app == "2":
                    qn = it["id"].rsplit("Q", 1)[-1]
                    structured = qn.endswith("09")
                    exp = "marks" if structured else "mc"
                    if it["type"] != exp:
                        type_bad.append(it["id"])
                    if structured and it.get("fullMarks") != 10:
                        type_bad.append(it["id"])
        good = (
            len(ids) == spec["count"]
            and dup == 0
            and not bad_id
            and not year_mismatch
            and years == YEARS
            and mc == spec["mc"]
            and marks == spec["marks"]
            and not invented
            and not type_bad
            and (not spec["mc"] or missing_answer_flag)
            and cfg.get("bankQuestionCount") == spec["count"]
        )
        if app == "2" and 2022 not in years:
            good = False
        ok &= good
        all_ids.extend(ids)
        print(
            f"{app}: ids={len(ids)} expect={spec['count']} dup={dup} bad_id={len(bad_id)} "
            f"mc={mc} marks={marks} invented_answers={len(invented)} type_bad={len(type_bad)} "
            f"years={years[0]}-{years[-1]} -> {'OK' if good else 'FAIL'}"
        )
        for name, lst in (
            ("bad_id", bad_id),
            ("year_mismatch", year_mismatch),
            ("invented", invented),
            ("type_bad", type_bad),
        ):
            if lst:
                print("   ", name, lst[:20])
        if years != YEARS:
            print("    years", years)

    unique = len(set(all_ids))
    total_ok = len(all_ids) == 1116 and unique == 1116
    ok &= total_ok
    print(f"total ids={len(all_ids)} unique={unique} -> {'OK' if total_ok else 'FAIL'}")

    # index.html must load the three unchanged banks
    html = (APP / "index.html").read_text(encoding="utf-8")
    for name in ("data-1a.js", "data-1b.js", "data-2.js", "config.js"):
        if name not in html:
            print("index.html missing", name)
            ok = False
    cfg = (APP / "config.js").read_text(encoding="utf-8")
    if "https://script.google.com/macros/s/" not in cfg or "/exec" not in cfg:
        print("config.js missing physics Apps Script URL")
        ok = False
    if "PASTE_PHYSICS_APPS_SCRIPT_WEB_APP_URL_HERE" in cfg or "PASTE_PHYSICS_SYNC_KEY_HERE" in cfg:
        print("config.js still has physics placeholders")
        ok = False
    sw = (APP / "sw.js").read_text(encoding="utf-8")
    if "config.js" not in sw or "index.html" not in sw or "isNetworkFirst" not in sw:
        print("sw.js should prefer the network for config.js and index.html")
        ok = False
    banned = [
        "hkdse-sync-2026",
        "AKfycbw7Ra257w55hTCQVL1kW2QI2Fl6ao2-MbUHJsRWle67_c6vAufHEKj7odoqd7OJhA4",
        "dse-math-p1",
    ]
    for path in APP.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in {".js", ".html", ".gs", ".json"}:
            continue
        text = path.read_text(encoding="utf-8")
        for token in banned:
            if token in text:
                print(f"banned maths sync token in {path}: {token}")
                ok = False
    print("sync placeholders and maths isolation ->", "OK" if ok else "CHECK ABOVE")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
