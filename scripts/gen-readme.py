#!/usr/bin/env python3
"""Regenerate the skills index in README.md from each skill's SKILL.md frontmatter.

Zero dependencies (stdlib only). Run from the repo root:

    python3 scripts/gen-readme.py

It scans every top-level folder that contains a SKILL.md, reads its `name` and
`description` frontmatter, and rewrites the block between these markers in README.md:

    <!-- SKILLS:START -->
    <!-- SKILLS:END -->

Add those two marker lines to your README once (where you want the list). If they
are missing, the script inserts the list under a `## Skills` heading, or appends one.
Everything else in the README is left untouched, so it never grows on its own.
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # repo root = scripts/..
START = "<!-- SKILLS:START -->"
END = "<!-- SKILLS:END -->"


def parse_frontmatter(text):
    m = re.match(r"^---\s*\n(.*?)\n---\s*(?:\n|$)", text, re.S)
    if not m:
        return {}
    lines = m.group(1).split("\n")
    data, i = {}, 0
    while i < len(lines):
        km = re.match(r"^([A-Za-z0-9_-]+):\s?(.*)$", lines[i])
        if km:
            key, val = km.group(1), km.group(2).strip()
            if val in (">", ">-", ">+", "|", "|-", "|+"):  # block scalar
                block, i = [], i + 1
                while i < len(lines) and (lines[i].startswith((" ", "\t")) or lines[i].strip() == ""):
                    block.append(lines[i].strip())
                    i += 1
                data[key] = " ".join(x for x in block if x).strip()
                continue
            data[key] = val.strip().strip('"').strip("'")
        i += 1
    return data


def collapse(s):
    return re.sub(r"\s+", " ", s).strip()


def summarize(s, limit=140):
    """First sentence of the description, for a tidy one-line index entry."""
    s = collapse(s)
    m = re.search(r"[。.!?！？](\s|$)", s)
    if m and m.end() - 1 <= limit:
        return s[: m.start() + 1]
    return (s[:limit].rstrip() + "…") if len(s) > limit else s


def find_skills(root):
    out = []
    for name in sorted(os.listdir(root)):
        p = os.path.join(root, name)
        md = os.path.join(p, "SKILL.md")
        if name.startswith(".") or not os.path.isdir(p) or not os.path.isfile(md):
            continue
        with open(md, encoding="utf-8") as f:
            fm = parse_frontmatter(f.read())
        out.append((fm.get("name", name), summarize(fm.get("description", ""))))
    return out


def build_section(skills):
    rows = [START, ""]
    for name, desc in skills:
        rows.append(f"- **{name}** — {desc}" if desc else f"- **{name}**")
    rows += ["", END]
    return "\n".join(rows)


def main():
    readme = os.path.join(ROOT, "README.md")
    section = build_section(find_skills(ROOT))
    text = open(readme, encoding="utf-8").read() if os.path.isfile(readme) else "# skills\n\n## Skills\n\n" + START + "\n" + END + "\n"
    if START in text and END in text:
        new = re.sub(re.escape(START) + r".*?" + re.escape(END), lambda _: section, text, flags=re.S)
    elif re.search(r"^##\s+Skills\s*$", text, re.M):
        new = re.sub(r"^##\s+Skills\s*$", lambda m: m.group(0) + "\n\n" + section, text, count=1, flags=re.M)
    else:
        new = text.rstrip() + "\n\n## Skills\n\n" + section + "\n"
    open(readme, "w", encoding="utf-8").write(new)
    skills = find_skills(ROOT)
    print(f"Updated {readme} with {len(skills)} skill(s):")
    for n, _ in skills:
        print(f"  - {n}")


if __name__ == "__main__":
    main()
