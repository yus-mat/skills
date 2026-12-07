#!/usr/bin/env node
// refined-lint — レンダリング後の実スタイルで「クリスプさ」の機械判定できる項目を検査する。
// 使い方: node refined-lint.mjs <url|htmlファイル> [...more]
// 出力: 人間可読サマリ + 末尾にJSON。violation が1件でもあれば exit 1。
// candidate / signal はモデル確認用で exit コードに影響しない。
// 判断が要る項目（主役が立っているか・光学調整・状態の作り込み等）は SKILL.md 側でモデルが確認する。

import { pathToFileURL, fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';

// 準備不足（依存・Chrome）は、やるべき操作を表示して exit 2 で止める（違反の exit 1 と区別する）。
const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
let chromium;
try {
  ({ chromium } = await import('playwright-core'));
} catch (e) {
  if (e?.code !== 'ERR_MODULE_NOT_FOUND') throw e;
  console.error(`playwright-core が見つかりません。初回だけ次を実行してください:\n  cd "${SCRIPTS_DIR}" && npm install`);
  process.exit(2);
}

const DEFAULT_CHROME =
  process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : '/usr/bin/google-chrome';
const CHROME = process.env.CHROME_PATH || DEFAULT_CHROME;
if (!existsSync(CHROME)) {
  console.error(`Chrome が見つかりません: ${CHROME}\nChrome / Chromium の実行ファイルを CHROME_PATH で指定してください。例:\n  CHROME_PATH="/path/to/chrome" node refined-lint.mjs <url|htmlファイル>`);
  process.exit(2);
}
const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('usage: node refined-lint.mjs <url|file> [...]');
  process.exit(2);
}
const targets = args.map((a) =>
  /^https?:\/\//.test(a) ? a : (existsSync(a) ? pathToFileURL(a).href : a)
);

// ===== ブラウザ内で走る検査本体（計算後スタイルで判定） =====
function auditInPage() {
  const out = [];
  const add = (rule, sev, msg, el) => out.push({ rule, sev, msg, where: label(el) });
  const px = (v) => (v && v !== 'normal' ? parseFloat(v) || 0 : 0);
  const MONO = /mono|consol|menlo|courier|sfmono|ui-monospace/i;
  const CJK = /[぀-ヿ㐀-鿿＀-￯]/g;
  function label(el) {
    if (!el || !el.tagName) return '';
    const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28);
    const cls = el.classList && el.classList.length ? '.' + [...el.classList].join('.') : '';
    return `${el.tagName.toLowerCase()}${cls}${t ? ` “${t}”` : ''}`;
  }
  function directText(el) {
    let s = '';
    for (const n of el.childNodes) if (n.nodeType === 3) s += n.nodeValue;
    return s.trim();
  }
  const cjkRatio = (t) => (t.length ? (t.match(CJK) || []).length / t.length : 0);
  const visible = (el, cs) =>
    cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
  const parseRGBA = (c) => {
    const m = c && c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(parseFloat);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  // 有彩色判定: 彩度（max-min）が十分あり、透明すぎないもの。色相を30°刻みのビンに入れる。
  function hueBin(c) {
    const v = parseRGBA(c);
    if (!v || v.a < 0.3) return null;
    const r = v.r / 255, g = v.g / 255, b = v.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (d < 0.18) return null; // ほぼ無彩色（わずかに色温度を寄せたグレーは対象外）
    let h;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    return Math.round(h / 30) % 12;
  }
  // box-shadow を層に分解して {inset, x, y, blur, spread}
  function shadowLayers(s) {
    if (!s || s === 'none') return [];
    return s.split(/,(?![^(]*\))/).map((layer) => {
      const inset = /inset/.test(layer);
      const nums = (layer.replace(/rgba?\([^)]*\)|#[0-9a-f]+|inset/gi, '').match(/-?[\d.]+px|\b0\b/g) || []).map(parseFloat);
      const [x = 0, y = 0, blur = 0, spread = 0] = nums;
      return { inset, x, y, blur, spread };
    });
  }
  // 浮いた層: fixed/absolute、dialog、[popover]、メニュー/ツールチップ等の role、ドラッグ中の要素。祖先も見る。
  const FLOAT_ROLE = /^(dialog|alertdialog|menu|listbox|tooltip|status|alert)$/;
  const DRAG_CLASS = /(^|[\s_-])(is-)?dragg(ing|ed)\b|sortable-(chosen|drag|ghost)/;
  function isFloating(el) {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/fixed|absolute/.test(cs.position)) return true;
      if (p.tagName === 'DIALOG' || p.hasAttribute('popover')) return true;
      if (FLOAT_ROLE.test(p.getAttribute('role') || '')) return true;
      if (p.getAttribute('aria-grabbed') === 'true' || p.hasAttribute('data-dragging') ||
          p.getAttribute('data-state') === 'dragging' || DRAG_CLASS.test(p.getAttribute('class') || '')) return true;
    }
    return false;
  }

  const els = [...document.body.querySelectorAll('*')];
  const weights = new Map(), sizes = new Map(), families = new Map(), radii = new Map();
  const offgrid = new Map();
  const hues = new Map();
  let accentArea = 0;
  const docArea = Math.max(1, document.documentElement.scrollWidth * document.documentElement.scrollHeight);
  const bump = (m, k, el) => { const e = m.get(k); if (e) e.n++; else m.set(k, { n: 1, el }); };

  for (const el of els) {
    const cs = getComputedStyle(el);
    if (!visible(el, cs) || /^(SCRIPT|STYLE|HEAD|META|LINK)$/.test(el.tagName)) continue;
    const fs = px(cs.fontSize);
    const txt = directText(el);
    const rect = el.getBoundingClientRect();

    if (txt) {
      bump(weights, parseInt(cs.fontWeight, 10) || 400, el);
      bump(sizes, Math.round(fs * 2) / 2, el);
      const fam = cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');
      if (!MONO.test(fam)) bump(families, fam, el);
      // T5 大きな文字の字間（和文主体は除外）
      if (fs >= 32 && px(cs.letterSpacing) >= 0 && cjkRatio(txt) < 0.5)
        add('T5', 'candidate', `${Math.round(fs)}px で letter-spacing ${cs.letterSpacing}（詰めていない）`, el);
      bump(hues, hueBin(cs.color), el);
    }

    // T1 余白のグリッド（padding / gap / 上下 margin）。12px 以下は 2px 刻み、それより上は 4px 刻み。
    // margin が 96px（スケール上限）を超えるのは auto が解決された値とみなして除外する。
    const margin = (v) => (px(v) > 96 ? '0' : v);
    const spacing = [
      cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft,
      margin(cs.marginTop), margin(cs.marginBottom),
      /flex|grid/.test(cs.display) ? cs.rowGap : '0', /flex|grid/.test(cs.display) ? cs.columnGap : '0',
    ];
    for (const v of spacing) {
      const n = Math.round(px(v) * 100) / 100;
      if (n >= 2 && (n <= 12 ? n % 2 !== 0 : n % 4 !== 0)) bump(offgrid, n, el);
    }

    // T2 角丸の種類（見える箱だけ。full＝高さ/幅の半分以上や 999px 以上は除外）
    const r = px(cs.borderTopLeftRadius);
    const seen = (parseRGBA(cs.backgroundColor)?.a || 0) > 0 || px(cs.borderTopWidth) > 0 ||
      px(cs.borderLeftWidth) > 0 || (cs.boxShadow && cs.boxShadow !== 'none') || el.tagName === 'IMG';
    if (r > 0 && seen && r < 999 && r < Math.min(rect.width, rect.height) / 2 - 0.5) bump(radii, r, el);

    // T7 色: 背景・枠の有彩色と、アクセント面積
    const bgBin = hueBin(cs.backgroundColor);
    if (bgBin !== null) {
      bump(hues, bgBin, el);
      if (!txt || rect.width * rect.height > 0) accentArea += rect.width * rect.height;
    }
    if (px(cs.borderTopWidth) > 0) bump(hues, hueBin(cs.borderTopColor), el);

    // T6 影: 浮いた層以外の影は違反。浮いた層でも blur >24px は違反。
    // 状態リング（オフセット0・blur0）と inset は線の代用とみなし対象外。
    const layers = shadowLayers(cs.boxShadow).filter((l) => !l.inset && !(l.x === 0 && l.y === 0 && l.blur === 0));
    if (layers.length) {
      const maxBlur = Math.max(...layers.map((l) => l.blur));
      if (!isFloating(el)) add('T6', 'violation', `浮いた層ではない要素に影（blur ${maxBlur}px）`, el);
      else if (maxBlur > 24) add('T6', 'violation', `浮いた層の影の blur が ${maxBlur}px（>24）`, el);
    }

    // T9 本文の行長
    if (el.tagName === 'P' && txt.length > 40) {
      const ratio = cjkRatio(txt);
      if (ratio >= 0.5) {
        const perLine = rect.width / fs;
        if (perLine > 45) add('T9', 'candidate', `和文の1行が約${Math.round(perLine)}字（>45）`, el);
      } else {
        const ch = rect.width / (fs * 0.5);
        if (ch > 80) add('T9', 'candidate', `1行が約${Math.round(ch)}ch（>80）`, el);
      }
    }
  }

  // T8 表の数字に tabular-nums
  for (const table of document.querySelectorAll('table')) {
    const cells = [...table.querySelectorAll('td, th')].filter((c) => /\d/.test(c.textContent || ''));
    const prop = cells.filter((c) => !/tabular-nums/.test(getComputedStyle(c).fontVariantNumeric));
    if (prop.length) add('T8', 'candidate', `数字を含むセル ${prop.length}/${cells.length} が tabular-nums でない`, table);
  }

  // 集計系の判定
  const fmt = (m) => [...m.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `${k}(${v.n})`).join(', ');
  if (radii.size > 3) add('T2', 'violation', `角丸が ${radii.size} 種: ${fmt(radii)}（2段＋full まで）`, null);
  else if (radii.size === 3) add('T2', 'candidate', `角丸が 3 種: ${fmt(radii)}（既定は2段＋full）`, null);
  if (weights.size > 3) add('T3', 'violation', `font-weight が ${weights.size} 種: ${fmt(weights)}（3種まで）`, null);
  if (sizes.size > 9) add('T4', 'violation', `font-size が ${sizes.size} 種: ${fmt(sizes)}（9段まで）`, null);
  if (families.size > 2) add('T10', 'violation', `書体（等幅除く）が ${families.size} 種: ${fmt(families)}`, null);
  const primary = [...families.entries()].sort((a, b) => b[1].n - a[1].n)[0];
  if (primary && /^inter$/i.test(primary[0]))
    add('T10', 'candidate', `主書体が Inter（既定にしない。選んだ理由を1行で書く）`, null);
  if (primary && /^(system-ui|-apple-system|blinkmacsystemfont|segoe ui|helvetica|helvetica neue|arial|sans-serif|roboto)$/i.test(primary[0]))
    add('T10', 'candidate', `主書体が ${primary[0]}（無指定のまま。references/fonts.md から選ぶ）`, null);
  hues.delete(null);
  if (hues.size >= 2)
    add('T7', 'candidate', `有彩色の色相が ${hues.size} 系統（30°ビン: ${fmt(hues)}）。アクセント1色＋状態色以外は削る`, null);
  const accentPct = Math.round((accentArea / docArea) * 1000) / 10;
  if (accentPct > 10) add('T7', 'candidate', `有彩色の面が全体の約${accentPct}%（目安10%以下）`, null);
  const offTotal = [...offgrid.values()].reduce((s, v) => s + v.n, 0);
  if (offTotal) add('T1', 'candidate', `余白スケール外の値 ${offTotal} 箇所: ${fmt(offgrid)}`, [...offgrid.values()][0].el);

  return {
    findings: out,
    tokens: {
      radii: fmt(radii), weights: fmt(weights), sizes: fmt(sizes), families: fmt(families),
      accentAreaPct: accentPct,
    },
  };
}

// ===== 実行 =====
// Chrome のサンドボックスは有効にして起動する（Playwright の既定は無効なので明示する）。
// root で動くコンテナ等で起動できないときだけ LINT_NO_SANDBOX=1 で無効にする。
const browser = await chromium.launch({
  executablePath: CHROME,
  chromiumSandbox: process.env.LINT_NO_SANDBOX !== '1',
});
const report = [];
for (const url of targets) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    const r = await page.evaluate(auditInPage);
    report.push({ target: url, ...r });
  } catch (e) {
    report.push({ target: url, error: String(e) });
  } finally {
    await page.close();
  }
}
await browser.close();

// ===== 出力 =====
let hard = 0;
for (const r of report) {
  console.log(`\n=== ${r.target} ===`);
  if (r.error) { console.log('  ERROR:', r.error); hard++; continue; }
  const hv = r.findings.filter((f) => f.sev === 'violation');
  const cand = r.findings.filter((f) => f.sev === 'candidate');
  hard += hv.length;
  if (hv.length === 0) console.log('  violation: なし ✅');
  for (const f of hv) console.log(`  ✗ [${f.rule}] ${f.msg}${f.where ? `  — ${f.where}` : ''}`);
  for (const f of cand) console.log(`  ? [${f.rule}] ${f.msg}${f.where ? `  — ${f.where}` : ''}  (モデル確認)`);
  const t = r.tokens;
  console.log(`  実測トークン: 角丸 ${t.radii || '-'} / 太さ ${t.weights} / サイズ ${t.sizes} / 書体 ${t.families} / 有彩色面 ${t.accentAreaPct}%`);
}
console.log('\n--- JSON ---');
console.log(JSON.stringify(report, null, 2));
process.exit(hard > 0 ? 1 : 0);
