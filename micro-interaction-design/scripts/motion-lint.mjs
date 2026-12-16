#!/usr/bin/env node
// motion-lint — レンダリング後の実スタイルで、マイクロインタラクションの機械判定できる項目を検査する。
// 使い方: node motion-lint.mjs <url|htmlファイル> [...more]
// 出力: 人間可読サマリ + 末尾にJSON。violation が1件でもあれば exit 1。
// candidate はモデル確認用で exit コードに影響しない。
// 「どこに動きを足すべきか」の判断は SKILL.md 側でモデルが行う。ここでは
//  - 動かしてはいけないもの（レイアウト・長すぎる時間・reduced-motion 無視）を数え、
//  - 状態は変わるのに動きが無い箇所（瞬間切替）を候補として列挙する。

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
  console.error(`Chrome が見つかりません: ${CHROME}\nChrome / Chromium の実行ファイルを CHROME_PATH で指定してください。例:\n  CHROME_PATH="/path/to/chrome" node motion-lint.mjs <url|htmlファイル>`);
  process.exit(2);
}
const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('usage: node motion-lint.mjs <url|file> [...]');
  process.exit(2);
}
const targets = args.map((a) =>
  /^https?:\/\//.test(a) ? a : (existsSync(a) ? pathToFileURL(a).href : a)
);

// ===== ブラウザ内: 動きの棚卸し（transition / animation / keyframes） =====
// mode: 'normal' | 'reduce'。reduce では「まだ動いているもの」だけを返す。
function collectMotion(mode) {
  const LAYOUT = /^(width|height|min-width|min-height|max-width|max-height|top|left|right|bottom|inset.*|margin.*|padding.*|flex-basis|flex|font-size|letter-spacing|line-height|border-width|border-.*-width|gap|row-gap|column-gap)$/;
  const MOVE = /^(transform|translate|scale|rotate|all)$/;
  const MOVE_KF = /^(transform|translate|scale|rotate|top|left|right|bottom|margin.*|offset.*)$/;
  const INTERACTIVE = 'button, a[href], input, select, textarea, summary, label[for], [role=button], [role=switch], [role=tab], [role=checkbox], [role=radio], [role=menuitem], [role=option], [tabindex]:not([tabindex="-1"])';
  const LOADING = '[aria-busy=true], [role=progressbar], [role=meter], [role=status], .spinner, .loader, .loading, .skeleton, [class*=spinner], [class*=skeleton], [class*=loading], [class*=shimmer]';

  function label(el, pseudo) {
    if (!el || !el.tagName) return '';
    const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28);
    const cls = el.classList && el.classList.length ? '.' + [...el.classList].join('.') : '';
    return `${el.tagName.toLowerCase()}${cls}${pseudo || ''}${t ? ` “${t}”` : ''}`;
  }
  const ms = (v) => v.split(',').map((s) => { s = s.trim(); return s.endsWith('ms') ? parseFloat(s) : parseFloat(s) * 1000; });
  const list = (v) => v.split(/,(?![^(]*\))/).map((s) => s.trim());
  const at = (arr, i) => arr[i % arr.length];

  // keyframes 名 → 動かすプロパティ集合
  const keyframes = new Map();
  let hasReduceQuery = false;
  function walk(rules) {
    for (const r of rules) {
      if (r.type === CSSRule.KEYFRAMES_RULE) {
        const props = new Set();
        for (const k of r.cssRules) for (let i = 0; i < k.style.length; i++) props.add(k.style[i]);
        keyframes.set(r.name, props);
      } else if (r.cssRules) {
        const cond = r.conditionText || (r.media && r.media.mediaText) || '';
        if (/prefers-reduced-motion/.test(cond)) hasReduceQuery = true;
        walk(r.cssRules);
      }
    }
  }
  for (const s of document.styleSheets) { try { walk(s.cssRules); } catch (e) { /* cross-origin */ } }

  const items = [];
  for (const el of document.querySelectorAll('body, body *')) {
    for (const pseudo of [null, '::before', '::after']) {
      const cs = getComputedStyle(el, pseudo);
      if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue;
      const interactive = el.matches(INTERACTIVE);
      const loading = !!el.closest(LOADING);
      // transition
      const props = list(cs.transitionProperty), durs = ms(cs.transitionDuration), dels = ms(cs.transitionDelay), eases = list(cs.transitionTimingFunction);
      props.forEach((p, i) => {
        const d = at(durs, i);
        if (!(d > 10) || p === 'none') return;
        items.push({ kind: 'transition', prop: p, dur: d, delay: at(dels, i), ease: at(eases, i), interactive, loading, where: label(el, pseudo), el });
      });
      // animation
      if (cs.animationName !== 'none') {
        const names = list(cs.animationName), adurs = ms(cs.animationDuration), iters = list(cs.animationIterationCount), aeases = list(cs.animationTimingFunction), adels = ms(cs.animationDelay);
        names.forEach((n, i) => {
          const d = at(adurs, i);
          if (n === 'none' || !(d > 10)) return;
          const kprops = [...(keyframes.get(n) || [])];
          items.push({ kind: 'animation', name: n, kprops, dur: d, delay: at(adels, i), ease: at(aeases, i), infinite: at(iters, i) === 'infinite', interactive, loading, where: label(el, pseudo), el });
        });
      }
    }
  }

  const out = [];
  const add = (rule, sev, msg, where) => out.push({ rule, sev, msg, where });

  // M11 子が親の visibility を自分の transition で遷移させる（* に visibility を足したとき等）。
  // 開いた直後の 1 フレーム目は子がまだ hidden なので、メニュー・ダイアログの中への focus() が効かない
  const visT = (el) => list(getComputedStyle(el).transitionProperty).includes('visibility');
  const visKids = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visT(el)) continue;
    let a = el.parentElement;
    while (a && a !== document.body && !visT(a)) a = a.parentElement;
    if (a && a !== document.body && el.matches(INTERACTIVE)) visKids.push(el);
  }
  if (visKids.length)
    add('M11', 'violation', `${mode === 'reduce' ? 'reduced-motion で' : ''}子の要素まで visibility を transition している（${visKids.length} 件）。開いた直後のフォーカス移動が効かない。visibility の遷移は開閉する箱だけに付け、* の一覧には入れない`, label(visKids[0]));

  if (mode === 'reduce') {
    for (const it of items) {
      if (it.kind === 'transition' && MOVE.test(it.prop) && !it.loading)
        // 移動量を 0 にする書き方（--shift:0 等）もあるので、静的には違反と決めない
        add('M4', 'candidate', `reduced-motion でも ${it.prop} の transition が ${it.dur}ms 残っている（移動量が 0 になっているか確認。なっていなければ不透明度・色だけに落とす）`, it.where);
      if (it.kind === 'animation' && it.kprops.some((p) => MOVE_KF.test(p)))
        add('M4', it.loading ? 'candidate' : 'violation', `reduced-motion でも @keyframes ${it.name} が移動・拡大を含んで ${it.dur}ms${it.infinite ? '・無限' : ''} 動く`, it.where);
    }
    return { findings: out };
  }

  const durations = new Map(), easings = new Map();
  const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  let moves = 0, loadAnims = 0;
  for (const it of items) {
    bump(durations, `${Math.round(it.dur)}ms`);
    bump(easings, it.ease);
    const props = it.kind === 'transition' ? [it.prop] : it.kprops;
    // M1 レイアウトを動かす
    for (const p of props) {
      if (p === 'all') add('M1', 'violation', `transition: all（変わったものが全部動く。動かすプロパティを列挙する）`, it.where);
      else if (LAYOUT.test(p)) add('M1', 'violation', `${it.kind === 'animation' ? `@keyframes ${it.name} が ` : ''}レイアウトのプロパティ ${p} を動かしている（transform / opacity に置き換える。出入りの大きさは grid-template-rows / columns で）`, it.where);
    }
    if (props.some((p) => MOVE.test(p) || MOVE_KF.test(p))) moves++;
    // M2 長さ
    if (it.kind === 'animation' && it.infinite) {
      if (!it.loading) add('M6', 'candidate', `無限ループのアニメーション @keyframes ${it.name}（読み込み中の表示以外で注意を引き続けていないか）`, it.where);
    } else if (it.dur > 400 && it.loading && /linear/.test(it.ease)) {
      // 進み具合・残り時間のバー（role=progressbar 等の中の linear）は実際の時間に合わせるので上限の外
    } else if (it.dur > 400) {
      add('M2', 'violation', `${it.kind === 'animation' ? `@keyframes ${it.name}` : it.prop} が ${Math.round(it.dur)}ms（上限400ms）`, it.where);
    } else if (it.interactive && it.kind === 'transition' && it.dur > 200) {
      add('M2', 'candidate', `操作要素の ${it.prop} が ${Math.round(it.dur)}ms（hover・押下への即時反応は200ms以下）`, it.where);
    }
    // M3 イージング
    const bez = /cubic-bezier\(([^)]+)\)/.exec(it.ease);
    if (bez) {
      const [, y1, , y2] = bez[1].split(',').map(parseFloat);
      if (y1 > 1 || y2 > 1 || y1 < 0 || y2 < 0) add('M3', 'candidate', `オーバーシュートするイージング ${it.ease}（完了などの瞬間だけ。常用しない）`, it.where);
    } else if (it.ease === 'ease' ) add('M3', 'candidate', `イージングが既定の ease のまま（ease-out 系トークンを選ぶ）`, it.where);
    else if (it.ease === 'linear' && !(it.kind === 'animation' && it.infinite) && !it.loading) add('M3', 'candidate', `有限の動きに linear（進捗・ループ以外は ease-out 系）`, it.where);
    else if (/ease-in$|steps/.test(it.ease)) add('M3', 'candidate', `イージング ${it.ease}（入る動きは ease-out 系。出る動きの短い ease-in は可）`, it.where);
    // M7 読み込み時の登場演出
    if (it.kind === 'animation' && !it.infinite) loadAnims++;
  }
  if (loadAnims > 0)
    add('M7', 'candidate', `読み込み直後に ${loadAnims} 件のアニメーションが走っている（登場演出は原則なし。初回の1回きりなら理由を書く）`, null);
  if (moves > 0 && !hasReduceQuery)
    add('M4', 'violation', `移動・拡大の動きが ${moves} 件あるのに @media (prefers-reduced-motion) が1つも無い`, null);

  // M10 開閉の切り抜き（overflow）が、中の要素の外側に描くリング・影を切っている
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.boxShadow === 'none' || el.getClientRects().length === 0 || cs.visibility === 'hidden' || cs.opacity === '0') continue;
    let ring = 0, blurExt = 0;
    for (const sh of cs.boxShadow.split(/,(?![^(]*\))/)) {
      if (/inset/.test(sh)) continue;
      const [x = 0, y = 0, blur = 0, spread = 0] = (sh.replace(/[a-z-]+\([^)]*\)/g, '').match(/-?[\d.]+px/g) || []).map(parseFloat);
      if (!x && !y && !blur && spread > 0) ring = Math.max(ring, spread); // 線の代わりのリング
      else blurExt = Math.max(blurExt, Math.max(Math.abs(x), Math.abs(y)) + spread + blur / 2);
    }
    if (!ring && blurExt < 1) continue;
    let a = el.parentElement;
    while (a && a !== document.body && getComputedStyle(a).overflow === 'visible') a = a.parentElement;
    if (!a || a === document.body) continue;
    const r = el.getBoundingClientRect(), ar = a.getBoundingClientRect();
    // 閉じている・スクロールしているなど、要素自体がはみ出しているときは対象外
    if (r.left < ar.left - 0.5 || r.top < ar.top - 0.5 || r.right > ar.right + 0.5 || r.bottom > ar.bottom + 0.5) continue;
    const gaps = [r.left - ar.left, r.top - ar.top, ar.right - r.right, ar.bottom - r.bottom];
    // リングは端に接していても切れれば線が欠けて見える。ぼかした影は、端に接して置いたもの（シート・全幅の行）の切れは意図とみなす
    const cut = ring ? gaps.some((g) => g < ring - 0.01) : gaps.some((g) => g >= 1 && g < blurExt);
    if (cut) add('M10', 'candidate', `${ring ? `外側のリング（${ring}px）` : `影（約${Math.round(blurExt)}px）`}が、親の overflow: ${getComputedStyle(a).overflow} で切れている（切り抜き枠を padding＋負の margin で広げる。snippets 11）`, label(el));
  }

  // 浮いた層の出入り（瞬間切替の候補）
  const LAYER = 'dialog, [popover], [role=dialog], [role=alertdialog], [role=menu], [role=listbox], [role=tooltip], [role=status], [role=alert], .toast, .modal, .popover, .dropdown, .menu, .tooltip, [class*=toast], [class*=snackbar]';
  const animated = new Set(items.map((it) => it.el));
  const srOnly = (el, cs) => /rect\(0(px)?,? 0(px)?/.test(cs.clip) || /inset\(50%\)/.test(cs.clipPath) ||
    (cs.display !== 'none' && el.getClientRects().length > 0 && el.offsetWidth <= 1 && el.offsetHeight <= 1);
  for (const el of document.querySelectorAll(LAYER)) {
    if (animated.has(el)) continue;
    // 動く層の中身（トーストの文言など）と、読み上げ専用の領域は対象外
    let p = el.parentElement, inside = false;
    while (p) { if (animated.has(p)) { inside = true; break; } p = p.parentElement; }
    if (inside) continue;
    const cs0 = getComputedStyle(el);
    if (srOnly(el, cs0)) continue;
    // 空の入れ物（トーストを差し込む領域など）は、中に入るものが動くので対象外
    if (!el.children.length && !el.textContent.trim()) continue;
    // 画面に浮かない（static / relative の）status 等は通知の層ではない
    if (/^(static|relative)$/.test(cs0.position) && !el.matches('dialog, [popover], [role=dialog], [role=alertdialog], [role=menu], [role=listbox], [role=tooltip]')) continue;
    const fixed = cs0.position;
    add('M9', 'candidate', `浮いた層・通知（${fixed}）に出入りの動きが無い（瞬間切替）`, label(el));
  }

  return {
    findings: out,
    tokens: {
      durations: [...durations.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}(${v})`).join(', '),
      easings: [...easings.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}(${v})`).join(', '),
      motionCount: items.length,
      hasReduceQuery,
    },
  };
}

// ===== ブラウザ内: 操作要素に印を付け、状態ごとの見た目を記録する =====
function markInteractive() {
  const INTERACTIVE = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=switch], [role=tab], [role=checkbox], [role=radio], [role=menuitem], [role=option]';
  // 操作要素に加え、:hover のスタイルを持つ要素（カードの浮き上がり等）も調べる
  const targets = new Set(document.querySelectorAll(INTERACTIVE));
  const hoverSel = [];
  const walk = (rules) => { for (const r of rules) {
    if (r.selectorText && r.selectorText.includes(':hover')) hoverSel.push(...r.selectorText.split(',').filter((x) => x.includes(':hover')));
    else if (r.cssRules) walk(r.cssRules);
  } };
  for (const sh of document.styleSheets) { try { walk(sh.cssRules); } catch (e) { /* cross-origin */ } }
  for (const sel of hoverSel) {
    const base = sel.replace(/:hover.*$/, '').trim();
    if (!base) continue;
    try { for (const el of document.querySelectorAll(base)) targets.add(el); } catch (e) { /* 解釈できないセレクタ */ }
  }
  const groups = new Map();
  for (const el of targets) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.getClientRects().length === 0 || el.disabled) continue;
    const key = `${el.tagName}|${el.getAttribute('role') || ''}|${el.getAttribute('type') || ''}|${[...el.classList].sort().join('.')}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(el);
  }
  let i = 0;
  const meta = [];
  for (const [, els] of groups) {
    if (i >= 60) break;
    // 同型は最大4個まで調べる（選択中の1個だけ hover で変わらない、などの誤検知を避ける）
    const ids = els.slice(0, 4).map((e, k) => { e.setAttribute('data-motion-lint', `${i}-${k}`); return `${i}-${k}`; });
    const el = els[0];
    const t = (el.textContent || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 28);
    const cls = el.classList.length ? '.' + [...el.classList].join('.') : '';
    const r = el.getBoundingClientRect();
    // 状態変化に transition が付いているか（瞬間切替の判定用）
    const has = (cs) => cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0);
    const csEl = getComputedStyle(el);
    const timed = has(csEl) || has(getComputedStyle(el, '::before')) || has(getComputedStyle(el, '::after')) ||
      [...el.querySelectorAll('*')].slice(0, 8).some((k) => has(getComputedStyle(k)));
    const nonInteractive = !el.matches(INTERACTIVE);
    const field = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(checkbox|radio|button|submit|reset)$/.test(el.type);
    meta.push({ i, ids, field, nonInteractive, where: `${el.tagName.toLowerCase()}${cls}${t ? ` “${t}”` : ''}`, n: els.length, area: r.width * r.height, timed });
    i++;
  }
  // 以降の見た目の比較は、遷移の途中の値を拾わないよう動きを止めて行う
  const st = document.createElement('style');
  st.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}';
  document.head.appendChild(st);
  return meta;
}
function snapshot(i) {
  const el = document.querySelector(`[data-motion-lint="${i}"]`);
  const P = ['background-color', 'color', 'border-top-color', 'box-shadow', 'opacity', 'transform', 'outline-style', 'outline-width', 'outline-color', 'text-decoration-line', 'filter', 'scale', 'translate'];
  const pick = (cs) => P.map((p) => cs.getPropertyValue(p)).join('|');
  // hover で子要素（チェックの円・アイコン等）だけが変わる作りもあるので、子孫も最大8個まで見る
  const kids = [...el.querySelectorAll('*')].slice(0, 8).map((k) => pick(getComputedStyle(k))).join('/');
  return {
    self: pick(getComputedStyle(el)) + kids,
    pseudo: pick(getComputedStyle(el, '::before')) + pick(getComputedStyle(el, '::after')),
    transform: getComputedStyle(el).transform + getComputedStyle(el).translate + getComputedStyle(el).scale,
    focus: ['outline-style', 'outline-width', 'box-shadow'].map((p) => getComputedStyle(el).getPropertyValue(p)).join('|'),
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
    const r = await page.evaluate(collectMotion, 'normal');
    // reduced-motion をエミュレートして、まだ動くものを数える
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const rr = await page.evaluate(collectMotion, 'reduce');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    r.findings.push(...rr.findings);

    // 操作要素の状態（hover / active / focus-visible）を強制して見た目の変化を調べる
    const meta = await page.evaluate(markInteractive);
    const cdp = await page.context().newCDPSession(page);
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    await cdp.send('CSS.enable');
    for (const m of meta) {
      const res = [];
      for (const id of m.ids) {
        const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-motion-lint="${id}"]` });
        if (!nodeId) continue;
        const base = await page.evaluate(snapshot, id);
        const states = {};
        for (const st of ['hover', 'active', 'focus-visible']) {
          await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: st === 'focus-visible' ? ['focus', 'focus-visible'] : [st] });
          states[st] = await page.evaluate(snapshot, id);
        }
        await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
        res.push({ base, states });
      }
      if (!res.length) continue;
      const changed = (r, st) => r.states[st].self !== r.base.self || r.states[st].pseudo !== r.base.pseudo;
      const any = (st) => res.some((r) => changed(r, st));
      const where = `${m.where}${m.n > 1 ? `（同型 ${m.n} 個）` : ''}`;
      const focusShown = res.every((r) => r.states['focus-visible'].focus !== r.base.focus && !/^none\|0px\|none$/.test(r.states['focus-visible'].focus));
      if (!m.nonInteractive && !focusShown) r.findings.push({ rule: 'M5', sev: 'violation', msg: 'focus-visible で見た目が変わらない（フォーカスリングが無い）', where });
      if (!m.field && !m.nonInteractive && !any('hover')) r.findings.push({ rule: 'M5', sev: 'candidate', msg: 'hover で見た目が変わらない', where });
      if (!m.field && !m.nonInteractive && !any('active') && !any('hover')) r.findings.push({ rule: 'M5', sev: 'candidate', msg: '押下（:active）で見た目が変わらない', where });
      if (!m.nonInteractive && (any('hover') || any('active')) && !m.timed)
        r.findings.push({ rule: 'M5', sev: 'candidate', msg: '状態は変わるが transition が無い（瞬間切替。即時反応の動きの候補）', where });
      if (res.some((x) => x.states.hover.transform !== x.base.transform) && m.area > 20000)
        r.findings.push({ rule: 'M8', sev: 'candidate', msg: '大きな要素が hover で移動・拡大する（カードの浮き上がり・傾き。控えめでは原則なし）', where });
    }
    await cdp.detach();
    report.push({ target: url, ...r });
  } catch (e) {
    report.push({ target: url, error: String(e) });
  } finally {
    await page.close();
  }
}
await browser.close();

// ===== 出力 =====
// 同じ規則・同じ文言の指摘はまとめる
function group(findings) {
  const m = new Map();
  for (const f of findings) {
    const k = `${f.rule}|${f.sev}|${f.msg}`;
    if (!m.has(k)) m.set(k, { ...f, wheres: [] });
    if (f.where) m.get(k).wheres.push(f.where);
  }
  return [...m.values()];
}
let hard = 0;
for (const r of report) {
  console.log(`\n=== ${r.target} ===`);
  if (r.error) { console.log('  ERROR:', r.error); hard++; continue; }
  const g = group(r.findings);
  const hv = g.filter((f) => f.sev === 'violation');
  const cand = g.filter((f) => f.sev === 'candidate');
  hard += hv.length;
  const show = (f) => {
    const w = f.wheres.length ? `  — ${f.wheres.slice(0, 3).join(' / ')}${f.wheres.length > 3 ? ` ほか${f.wheres.length - 3}件` : ''}` : '';
    return `[${f.rule}] ${f.msg}${w}`;
  };
  if (hv.length === 0) console.log('  violation: なし ✅');
  for (const f of hv) console.log(`  ✗ ${show(f)}`);
  for (const f of cand) console.log(`  ? ${show(f)}  (モデル確認)`);
  const t = r.tokens;
  console.log(`  実測: 動き ${t.motionCount} 件 / 長さ ${t.durations || '-'} / イージング ${t.easings || '-'} / reduced-motion ${t.hasReduceQuery ? 'あり' : 'なし'}`);
}
console.log('\n--- JSON ---');
console.log(JSON.stringify(report.map((r) => ({ ...r, findings: r.findings && group(r.findings) })), null, 2));
process.exit(hard > 0 ? 1 : 0);
