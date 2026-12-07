#!/usr/bin/env node
// anti-slop-lint — レンダリング後の実スタイルで「機械判定できるルール(①群)」を決定論的に検査する。
// 使い方: node anti-slop-lint.mjs <url|htmlファイル> [...more]
//   例) node anti-slop-lint.mjs ./index.html https://example.com/pricing
// 出力: 人間可読サマリ + 末尾にJSON。hard violation が1件でもあれば exit 1。
// 判断が要るルール(R1の装飾/機能・R10・R11・R9a 等)はここでは扱わない（SKILL.md側でモデルが判断）。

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
  console.error(`Chrome が見つかりません: ${CHROME}\nChrome / Chromium の実行ファイルを CHROME_PATH で指定してください。例:\n  CHROME_PATH="/path/to/chrome" node anti-slop-lint.mjs <url|htmlファイル>`);
  process.exit(2);
}
const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('usage: node anti-slop-lint.mjs <url|file> [...]');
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
  // 本文=空白を含む or 日本語(CJK)を含む。空白なしの単一トークン(APIキー/URL/数値)は本文でない=許可。
  const isProse = (t) => /\s/.test(t) || /[　-鿿＀-￯]/.test(t);
  function visibleBorder(cs) {
    return ['Top', 'Right', 'Bottom', 'Left'].filter(
      (s) => px(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none'
    );
  }
  const hasBg = (cs) => {
    const b = cs.backgroundColor;
    return b && b !== 'transparent' && b !== 'rgba(0, 0, 0, 0)';
  };
  // コントロール/中身(入力欄・ボタン・リンク・アイコン・画像・ラベル)は「箱」ではない（カード/コンテナのみ対象）
  const CONTROL = /^(INPUT|TEXTAREA|SELECT|BUTTON|A|SVG|IMG|LABEL|DL|DT|DD|TABLE|THEAD|TBODY|TR|TD|TH|UL|OL|LI)$/;
  const hasShadow = (cs) => cs.boxShadow && cs.boxShadow !== 'none';
  // タグ・バッジ・アバター・ドット・進捗バー等の小さな要素は“中身”で箱ではない（SKILL.md 用語）。
  // 箱＝ブロックレベルで、高さ40px以上かつ幅80px以上のもの。
  const isSmallOrInline = (el, cs) => {
    if (/^inline/.test(cs.display)) return true;
    const r = el.getBoundingClientRect();
    return r.height < 40 || r.width < 80;
  };
  const isBox = (el, cs) =>
    !CONTROL.test(el.tagName) &&
    !isSmallOrInline(el, cs) &&
    (hasBg(cs) || visibleBorder(cs).length > 0 || hasShadow(cs)) &&
    px(cs.borderRadius) > 0;
  // ドラッグ中の要素は状態レイヤー（R5 の例外）。
  const DRAG_CLASS = /(^|[\s_-])(is-)?dragg(ing|ed)\b|sortable-(chosen|drag|ghost)/;
  const isDragging = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      if (p.getAttribute('aria-grabbed') === 'true' || p.hasAttribute('data-dragging') ||
          p.getAttribute('data-state') === 'dragging' || DRAG_CLASS.test(p.getAttribute('class') || '')) return true;
    }
    return false;
  };
  // 箱の種類: 枠(border) / 影(shadow) / 面(背景トーンのみ)
  const boxKind = (cs) => ({ border: visibleBorder(cs).length > 0, shadow: !!hasShadow(cs) });

  const els = [...document.body.querySelectorAll('*')];
  for (const el of els) {
    const cs = getComputedStyle(el);
    const fs = px(cs.fontSize);
    const fw = parseInt(cs.fontWeight, 10) || 400;
    const txt = directText(el);

    if (txt) {
      // R3 見出しの太さ超過
      if (fs >= 28 && fw > 600) add('R3', 'violation', `ディスプレイ(${Math.round(fs)}px)で font-weight ${fw} (>600)`, el);
      else if (fs >= 18 && fs < 28 && fw >= 700) add('R3', 'candidate', `小見出し(${Math.round(fs)}px)で font-weight 700`, el);
      // R4 ディスプレイのイタリック
      if (fs >= 24 && /italic/.test(cs.fontStyle)) add('R4', 'violation', `ディスプレイ(${Math.round(fs)}px)で italic`, el);
      // R1 大文字アイブロウ（装飾/機能の別はモデル判断）
      if (cs.textTransform === 'uppercase') {
        const ls = px(cs.letterSpacing);
        if (MONO.test(cs.fontFamily) || (fs > 0 && ls / fs >= 0.05))
          add('R1', 'candidate', `uppercase + ${MONO.test(cs.fontFamily) ? '等幅' : `字間${(ls / fs).toFixed(3)}em`}`, el);
      }
      // R2 本文への等幅
      if (MONO.test(cs.fontFamily) && isProse(txt))
        add('R2', 'violation', `本文に等幅フォント: “${txt.slice(0, 24)}”`, el);
    }

    // R5 同一要素に border + shadow（ドラッグ中などの状態レイヤーは除外）
    if (visibleBorder(cs).length > 0 && cs.boxShadow && cs.boxShadow !== 'none' && !isDragging(el))
      add('R5', 'violation', `border と box-shadow を併用`, el);

    // R9b 同種の箱の段重ね（枠の中の枠・影の中の影）と、面の2段重ね。
    // コンテナの中に背景トーンのみの“面”を1段置くのは許可。
    if (isBox(el, cs)) {
      const k = boxKind(cs);
      const ancestors = [];
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const pcs = getComputedStyle(p);
        if (isBox(p, pcs)) ancestors.push({ p, k: boxKind(pcs) });
      }
      const sameBorder = k.border && ancestors.find((a) => a.k.border);
      const sameShadow = k.shadow && ancestors.find((a) => a.k.shadow);
      const toneOnly = !k.border && !k.shadow;
      if (sameBorder) add('R9b', 'violation', `枠の箱の中に枠の箱 (親: ${label(sameBorder.p)})`, el);
      else if (sameShadow) add('R9b', 'violation', `影の箱の中に影の箱 (親: ${label(sameShadow.p)})`, el);
      else if (toneOnly && ancestors.length >= 2) add('R9b', 'violation', `面が2段以上重なっている (親: ${label(ancestors[0].p)})`, el);
    }
  }

  // R7 アイコン署名（Lucide: viewBox 24 + stroke-width 1.5 + 丸キャップ）
  for (const svg of document.querySelectorAll('svg')) {
    const vb = (svg.getAttribute('viewBox') || '').trim();
    const node = svg.querySelector('[stroke-width]') || svg;
    const sw = parseFloat(node.getAttribute('stroke-width') || getComputedStyle(node).strokeWidth) || 0;
    const cap = node.getAttribute('stroke-linecap') || getComputedStyle(node).strokeLinecap;
    const lucideVB = /0 0 24 24/.test(vb);
    if (lucideVB && Math.abs(sw - 1.5) < 0.01 && cap === 'round')
      add('R7', 'candidate', `Lucide署名 (viewBox24/1.5px/round)`, svg);
  }

  // R8 装飾区切り線（<hr> と、兄弟で反復しない一辺ボーダー）。表/リストの行区切りは除外。
  let dividers = 0;
  for (const hr of document.querySelectorAll('hr')) { dividers++; }
  for (const el of els) {
    if (/^(TR|TD|TH|LI)$/.test(el.tagName)) continue;
    const cs = getComputedStyle(el);
    const sides = visibleBorder(cs);
    if (sides.length !== 1) continue;
    const parent = el.parentElement;
    if (!parent) continue;
    const sameSideSibs = [...parent.children].filter((c) => {
      if (c === el) return true;
      const b = visibleBorder(getComputedStyle(c));
      return b.length === 1 && b[0] === sides[0];
    });
    if (sameSideSibs.length >= 2) continue; // 反復=リスト/行の区切りとみなし除外
    dividers++;
  }

  // L5 等分ボックスの横並び（信号）
  const signals = [];
  for (const el of els) {
    const cs = getComputedStyle(el);
    if (!/flex|grid/.test(cs.display)) continue;
    const kids = [...el.children];
    const boxes = kids.filter((k) => isBox(k, getComputedStyle(k)));
    if (boxes.length >= 3) {
      const ws = boxes.map((b) => b.getBoundingClientRect().width);
      const eq = Math.max(...ws) - Math.min(...ws) <= 2;
      if (eq) signals.push({ rule: 'L5', sev: 'signal', msg: `等分な箱が横一列に${boxes.length}個`, where: label(el) });
    }
  }

  return { findings: out, counts: { dividers, dividerBudget: 2 }, signals };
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
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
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
  if (r.error) { console.log('  ERROR:', r.error); continue; }
  const hv = r.findings.filter((f) => f.sev === 'violation');
  const cand = r.findings.filter((f) => f.sev === 'candidate');
  hard += hv.length;
  if (hv.length === 0) console.log('  [A群] hard violation: なし ✅');
  for (const f of hv) console.log(`  ✗ [${f.rule}] ${f.msg}  — ${f.where}`);
  for (const f of cand) console.log(`  ? [${f.rule}] ${f.msg}  — ${f.where}  (モデル確認)`);
  console.log(`  区切り線(装飾): ${r.counts.dividers} / 予算 ${r.counts.dividerBudget}${r.counts.dividers > r.counts.dividerBudget ? '  ⚠超過' : ''}`);
  for (const s of r.signals) console.log(`  ⚑ [${s.rule}] ${s.msg}  — ${s.where}  (要意図確認)`);
}
console.log('\n--- JSON ---');
console.log(JSON.stringify(report, null, 2));
process.exit(hard > 0 ? 1 : 0);
