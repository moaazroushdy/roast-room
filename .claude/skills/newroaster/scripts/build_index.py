#!/usr/bin/env python
"""
Compile a lightweight `_retrieval_index.json` inside every seat brain folder under
`.claude/skills/roast-room/brains/<slug>/` so agents can quickly locate domain-relevant
frameworks (pricing, hiring, growth, capital, ops, risk, regional) without reading
hundreds of kilobytes of Markdown.
Usage:
  python .claude/skills/newroaster/scripts/build_index.py
"""
import json
import re
from pathlib import Path
BRAINS_DIR = Path(__file__).resolve().parents[2] / "roast-room" / "brains"
DOMAIN_KEYWORDS = {
    "pricing": r"\b(pric|discount|margin|ltv|cac|value equation|offer|upsell|tier|egp)\b",
    "hiring": r"\b(hire|hiring|fire|firing|team|integrator|delegate|assistant|culture|leader)\b",
    "growth": r"\b(growth|scale|leads|marketing|attention|content|ad|channel|churn|retention)\b",
    "capital": r"\b(cash|runway|debt|raise|equity|venture|investor|capital|moat|ruin|p10)\b",
    "strategy": r"\b(door|revers|focus|niche|compet|pivot|build|buy|pre-mortem|failure)\b",
    "ops": r"\b(process|scorecard|rock|meeting|system|bottleneck|cycle time|delivery)\b",
    "mena": r"\b(egypt|cairo|alexandria|ramadan|suez|gcc|middle east|erpnext|egp)\b",
}
def index_brain(brain_dir: Path):
    entries = []
    for fname in ["_hot.md", "frameworks.md", "principles.md", "positions.md"]:
        p = brain_dir / fname
        if not p.exists():
            continue
        text = p.read_text(encoding="utf-8", errors="replace")
        chunks = re.split(r"^#{2,3}[ \t]+", text, flags=re.M)
        for ch in chunks[1:]:
            lines = ch.strip().splitlines()
            if not lines:
                continue
            heading = lines[0].strip()
            body = " ".join(lines[1:]).strip()
            tags = [
                tag
                for tag, pat in DOMAIN_KEYWORDS.items()
                if re.search(pat, f"{heading} {body[:600]}", flags=re.I)
            ]
            entries.append({
                "file": fname,
                "heading": heading[:100],
                "tags": tags,
                "preview": body[:220],
            })
    out = brain_dir / "_retrieval_index.json"
    tmp = brain_dir / "_retrieval_index.json.tmp"
    tmp.write_text(json.dumps({"seat": brain_dir.name, "entries": entries}, indent=2) + "\n", encoding="utf-8")
    tmp.replace(out)
    return len(entries)
def main():
    if not BRAINS_DIR.exists():
        print(f"brains directory not found: {BRAINS_DIR}")
        return
    total = 0
    for d in sorted(BRAINS_DIR.iterdir()):
        if d.is_dir():
            count = index_brain(d)
            total += 1
            print(f"indexed {d.name}: {count} entries")
    print(f"done: {total} brains indexed")
if __name__ == "__main__":
    main()


