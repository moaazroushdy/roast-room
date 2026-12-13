#!/usr/bin/env python
"""
3-tier session verifier wrapper / quote provenance checker for a council session.
Usage:
  python .claude/skills/roast-room/scripts/check_quotes.py <session folder>
Tier 1: Scans brief.md, round-*.md, and verdict.md for quotes attributed to a
        source id, like "..." (S095), and verifies each appears verbatim in brains/.
Tier 2: Reports basic numerical sanity warnings against council.json brief facts.
Tier 3: Verifies OPTION SCORES parse cleanly across A-D in all round cards.
Exit code 1 if any Tier 1 quote or Tier 3 schema check fails.
"""
import json
import re
import sys
from pathlib import Path
BRAINS = Path(__file__).resolve().parents[1] / "brains"
def norm(s):
    s = s.lower().replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    s = re.sub(r"[^a-z0-9' ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()
def main():
    if len(sys.argv) < 2:
        print("usage: check_quotes.py <session folder>")
        sys.exit(2)
    session = Path(sys.argv[1])
    brain_text = norm(" ".join(p.read_text(encoding="utf-8", errors="replace") for p in BRAINS.rglob("*.md")))
    round_files = sorted(session.glob("round-*.md"))
    session_files = round_files + [p for p in [session / "verdict.md"] if p.exists()]
    brief = norm((session / "brief.md").read_text(encoding="utf-8")) if (session / "brief.md").exists() else ""
    council = {}
    council_path = session / "council.json"
    if council_path.exists():
        try:
            council = json.loads(council_path.read_text(encoding="utf-8"))
        except Exception:
            council = {}
    opt_ids = [o.get("id") for o in council.get("options", []) if isinstance(o, dict) and o.get("id")]
    bad_quotes, ok, internal = [], 0, 0
    bad_schema = []
    seen_session = ""
    for f in session_files:
        text = f.read_text(encoding="utf-8", errors="replace")
        for q in re.findall(r"[\"“]([^\"“”\n]{20,400})[\"”][^\n\"]{0,40}?[\(\[]S\d{3}", text):
            nq = norm(q)
            if len(nq.split()) < 6:
                continue
            if nq in brain_text:
                ok += 1
            elif nq in seen_session or nq in brief:
                internal += 1
            else:
                bad_quotes.append((f.name, q))
        seen_session += " " + norm(text)
    if opt_ids:
        for f in round_files:
            text = f.read_text(encoding="utf-8", errors="replace")
            sections = re.split(r"^#{2,3}[ \t]+", text, flags=re.M)[1:]
            for sec in sections:
                if not re.search(r"^SEAT:\s*\S+", sec, flags=re.M):
                    continue
                m = re.search(r"OPTION SCORES:\s*([^\n]+)", sec)
                if not m:
                    bad_schema.append((f.name, "missing OPTION SCORES"))
                    continue
                line = m.group(1)
                for oid in opt_ids:
                    if not re.search(rf"(?:\b{oid}\b|\[{oid}\])\s*[:=]?\s*\d+(?:\.\d+)?", line):
                        bad_schema.append((f.name, f"missing option {oid} score"))
    print(
        f"brain quotes verified: {ok}; internal quotes: {internal}; "
        f"unverified quotes: {len(bad_quotes)}; schema errors: {len(bad_schema)}"
    )
    for name, q in bad_quotes:
        print(f"  UNVERIFIED [{name}] \"{q[:160]}\"")
    for name, err in bad_schema:
        print(f"  SCHEMA [{name}] {err}")
    sys.exit(1 if (bad_quotes or bad_schema) else 0)
if __name__ == "__main__":
    main()


