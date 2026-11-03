#!/usr/bin/env python3
"""
design-tally linter — counts banned design patterns in code-based UI.

Covers rules 1, 5, 6 reliably and 2, 3, 4 as candidates. Rules 7-11 need human
judgement and are not checked here. Reads .css .scss .html .jsx .tsx .js .ts .vue .svelte.

  python3 tally.py <path> [path ...] [--json] [--quiet]

Exit code 1 if any hard-ban rule (1-6) has a hit, so it can gate a hook or CI step.
"""
import argparse, json, re, sys
from pathlib import Path

EXTS = {'.css', '.scss', '.sass', '.less', '.html', '.htm',
        '.jsx', '.tsx', '.js', '.ts', '.vue', '.svelte'}
SKIP_DIRS = {'node_modules', '.git', 'dist', 'build', '.next', 'out', 'coverage', 'vendor'}

MONO_HINTS = ('mono', 'courier', 'consolas', 'menlo', 'jetbrains',
              'sf mono', 'ui-monospace', 'roboto mono', 'source code')

RULES = {
    1: 'tracked/mono all-caps eyebrow',
    2: 'monospace on prose',
    3: 'heading weight >= 700',
    4: 'italic display type',
    5: 'border + shadow on one element',
    6: 'leading dot in a pill',
}
HARD = (1, 2, 3, 4, 5, 6)
CANDIDATE = (2, 3, 4)   # need human classification of prose vs heading
PROVABLE = (1, 5, 6)    # reliably detectable — these alone set the exit code


def kebab(s):
    return re.sub(r'(?<!^)(?=[A-Z])', '-', s).lower()


def to_px(v):
    if v is None:
        return None
    m = re.search(r'(-?[\d.]+)\s*px', v)
    return float(m.group(1)) if m else None


def tracking_em(v):
    """letter-spacing as em, converting px against a nominal 12px label size."""
    if v is None:
        return None
    m = re.search(r'(-?[\d.]+)\s*em', v)
    if m:
        return float(m.group(1))
    px = to_px(v)
    return px / 12.0 if px is not None else None


def is_mono(v):
    return bool(v) and any(h in v.lower() for h in MONO_HINTS)


def parse_css_decls(body):
    out = {}
    for part in body.split(';'):
        if ':' not in part:
            continue
        k, _, v = part.partition(':')
        k = k.strip().strip('"\'').lower()
        if k:
            out[kebab(k)] = v.strip().strip(',').strip()
    return out


def parse_js_obj(body):
    out = {}
    depth = 0
    buf = ''
    parts = []
    for ch in body:
        if ch in '([{':
            depth += 1
        elif ch in ')]}':
            depth -= 1
        if ch == ',' and depth == 0:
            parts.append(buf)
            buf = ''
        else:
            buf += ch
    parts.append(buf)
    for part in parts:
        if ':' not in part:
            continue
        k, _, v = part.partition(':')
        k = k.strip().strip('"\'`')
        v = v.strip().strip('"\'`')
        if k and not k.startswith('//'):
            out[kebab(k)] = v
    return out


def match_brace(text, start):
    """start points at the opening brace; return index just past its match."""
    depth = 0
    for i in range(start, len(text)):
        if text[i] == '{':
            depth += 1
        elif text[i] == '}':
            depth -= 1
            if depth == 0:
                return i
    return len(text) - 1


def extract_blocks(text, path):
    """Yield (decls_dict, offset) for every style block in the file."""
    blocks = []
    suffix = Path(path).suffix.lower()

    if suffix in {'.css', '.scss', '.sass', '.less'}:
        for m in re.finditer(r'\{([^{}]*)\}', text):
            blocks.append((parse_css_decls(m.group(1)), m.start()))

    # inline style="..." in any markup
    for m in re.finditer(r'style\s*=\s*"([^"]*)"', text):
        blocks.append((parse_css_decls(m.group(1)), m.start()))

    # JSX style={{ ... }}
    for m in re.finditer(r'style\s*=\s*\{\s*\{', text):
        inner = text.index('{', text.index('{', m.start()) + 1)
        close = match_brace(text, inner)
        blocks.append((parse_js_obj(text[inner + 1:close]), m.start()))

    # Tailwind-ish class strings -> synthesise decls
    for m in re.finditer(r'class(?:Name)?\s*=\s*["\']([^"\']+)["\']', text):
        cls = m.group(1)
        d = {}
        if re.search(r'\buppercase\b', cls):
            d['text-transform'] = 'uppercase'
        t = re.search(r'\btracking-(\w+)', cls)
        if t:
            scale = {'tighter': -0.05, 'tight': -0.025, 'normal': 0,
                     'wide': 0.025, 'wider': 0.05, 'widest': 0.1}
            d['letter-spacing'] = f"{scale.get(t.group(1), 0.1)}em"
        if re.search(r'\bfont-mono\b', cls):
            d['font-family'] = 'mono'
        w = re.search(r'\bfont-(bold|extrabold|black|semibold)\b', cls)
        if w:
            d['font-weight'] = {'semibold': '600', 'bold': '700',
                                'extrabold': '800', 'black': '900'}[w.group(1)]
        if re.search(r'\bitalic\b', cls):
            d['font-style'] = 'italic'
        if re.search(r'\bborder(?:-\d|\b)', cls) and re.search(r'\bshadow-(?!none)\w+', cls):
            d['border'] = '1px'
            d['box-shadow'] = 'shadow'
        s = re.search(r'\btext-(xs|sm|base|lg|xl|2xl|3xl|4xl|5xl)\b', cls)
        if s:
            d['font-size'] = {'xs': '12px', 'sm': '14px', 'base': '16px', 'lg': '18px',
                              'xl': '20px', '2xl': '24px', '3xl': '30px',
                              '4xl': '36px', '5xl': '48px'}[s.group(1)]
        if d:
            blocks.append((d, m.start()))
    return blocks


def line_of(text, off):
    return text.count('\n', 0, off) + 1


def check_blocks(text, path, hits):
    for d, off in extract_blocks(text, path):
        if not d:
            continue
        ln = line_of(text, off)
        where = f'{path}:{ln}'
        fam = d.get('font-family')
        size = to_px(d.get('font-size'))
        weight = d.get('font-weight', '')
        upper = (d.get('text-transform', '').lower() == 'uppercase')
        track = tracking_em(d.get('letter-spacing'))

        # 1 — tracked or mono all-caps eyebrow
        if upper and (is_mono(fam) or (track is not None and track >= 0.05)):
            detail = 'mono' if is_mono(fam) else f'{track:.3g}em'
            hits.setdefault(1, []).append(f'{where}  uppercase + {detail}')

        # 2 — monospace, candidate for prose
        if is_mono(fam) and not upper:
            hits.setdefault(2, []).append(f'{where}  mono family — confirm it is code/value')

        # 3 — weight >= 700
        wm = re.search(r'\d{3}', str(weight))
        heavy = (wm and int(wm.group()) >= 700) or str(weight).lower() in ('bold', 'bolder')
        if heavy:
            ctx = f', {size:.0f}px' if size else ''
            hits.setdefault(3, []).append(f'{where}  weight {weight}{ctx} — confirm heading')

        # 4 — italic at display size
        if d.get('font-style', '').lower() == 'italic':
            if size is None or size >= 18:
                hits.setdefault(4, []).append(f'{where}  italic{f", {size:.0f}px" if size else ""}')

        # 5 — border + shadow on one element
        has_border = any(k == 'border' or k.startswith('border-')
                         for k in d if 'radius' not in k) and \
            not str(d.get('border', '')).strip().lower().startswith('none')
        shadow = d.get('box-shadow', d.get('boxshadow', ''))
        if has_border and shadow and shadow.strip().lower() not in ('none', ''):
            hits.setdefault(5, []).append(f'{where}  border + box-shadow')
    return hits


PILL_RE = re.compile(
    r'border-?radius\s*[:=]\s*["\']?\s*(?:9{3,}|100|999)\w*|rounded-full', re.I)
DOT_RE = re.compile(
    r'border-?radius\s*[:=]\s*["\']?\s*50%|rounded-full', re.I)


def check_pill_dots(text, path, hits):
    """Heuristic: a pill-radius element whose first child is a small round shape."""
    for m in PILL_RE.finditer(text):
        window = text[m.end():m.end() + 320]
        child = re.search(r'<(div|span)\b[^>]*>', window)
        if not child:
            continue
        tag = child.group(0)
        if not DOT_RE.search(tag):
            continue
        w = to_px(re.search(r'width\s*[:=]\s*["\']?\s*([\d.]+px)', tag).group(1)) \
            if re.search(r'width\s*[:=]\s*["\']?\s*([\d.]+px)', tag) else None
        if w is None or w <= 12:
            hits.setdefault(6, []).append(
                f'{path}:{line_of(text, m.start())}  dot leads a pill')
    return hits


def walk(paths):
    for p in paths:
        p = Path(p)
        if p.is_file():
            yield p
        else:
            for f in p.rglob('*'):
                if f.is_file() and f.suffix.lower() in EXTS \
                        and not any(d in f.parts for d in SKIP_DIRS):
                    yield f


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('paths', nargs='+')
    ap.add_argument('--json', action='store_true')
    ap.add_argument('--quiet', action='store_true', help='tally only, no locations')
    a = ap.parse_args()

    hits, scanned = {}, 0
    for f in walk(a.paths):
        try:
            text = f.read_text(encoding='utf-8', errors='ignore')
        except OSError:
            continue
        scanned += 1
        rel = f.as_posix()
        check_blocks(text, rel, hits)
        check_pill_dots(text, rel, hits)

    if a.json:
        print(json.dumps({'scanned': scanned,
                          'counts': {k: len(v) for k, v in sorted(hits.items())},
                          'hits': {k: v for k, v in sorted(hits.items())}}, indent=2))
        return 1 if any(hits.get(r) for r in PROVABLE) else 0

    print(f'\nDesign tally — {scanned} file(s) scanned\n')
    print(f'{"Rule":<36}{"Count":>6}   Note')
    print('-' * 72)
    for r in HARD:
        n = len(hits.get(r, []))
        note = 'needs human check' if (r in CANDIDATE and n) else ''
        print(f'{str(r) + " " + RULES[r]:<36}{n:>6}   {note}')
    print('-' * 72)
    print('rules 7-11 (Lucide, dividers, cards, excess text, cross-variant) '
          'are not machine-checkable — judge by hand\n')

    if not a.quiet:
        for r in HARD:
            for h in hits.get(r, []):
                print(f'  [{r}] {h}')
        if any(hits.get(r) for r in HARD):
            print()

    return 1 if any(hits.get(r) for r in PROVABLE) else 0


if __name__ == '__main__':
    sys.exit(main())
