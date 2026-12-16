# 実装スニペット（snippets）

SKILL.md の候補表で「採用」にした箇所の実装例。素の CSS ＋最小限の JS。React / Tailwind でも同じ値で書き直せばよい。
**値は必ず SKILL.md B のトークンから取る。** ここに出てくる数値はすべてトークン経由。

目次: 0 トークンと reduced-motion ／ 1 hover・押下 ／ 2 スイッチ ／ 3 チェック ／ 4 タブの下線 ／ 5 文言・アイコンの差し替え ／
6 ボタンの処理中→完了 ／ 7 入力エラー ／ 8 トースト ／ 9 メニュー・ポップオーバー ／ 10 モーダル ／ 11 開閉（アコーディオン） ／
12 リストの追加・削除 ／ 13 数値の変化 ／ 14 完了の瞬間 ／ 15 ドラッグ＆ドロップ ／ 16 読み込み→内容 ／ 17 ボトムシート ／ 18 スワイプで削除 ／
19 方向のある切り替え ／ 20 並べ替え（FLIP） ／ 21 横の開閉 ／ 22 拡大して開く ／ 23 新着の知らせ ／ 24 トーストを重ねる

---

## 0. トークンと reduced-motion（最初に1回だけ置く）

```css
:root {
  /* ① 即時反応 */
  --dur-press: 100ms;   /* 押下 */
  --dur-hover: 150ms;   /* hover の色・面 */
  --dur-state: 200ms;   /* スイッチ・チェック・タブの下線・文言の差し替え・エラー */
  /* ② 出入り */
  --dur-enter: 240ms;   /* トースト・メニュー・モーダル・開閉が入る */
  --dur-exit: 160ms;    /* 出る（入るより短く） */
  /* ③ 1回きりの瞬間 */
  --dur-moment: 400ms;  /* 完了の印（上限） */

  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);    /* 既定。入る・止まる */
  --ease-move: cubic-bezier(0.65, 0, 0.35, 1);   /* 画面上にあるものが位置を変える（下線・つまみ） */
  --ease-exit: cubic-bezier(0.4, 0, 1, 1);       /* 出ていく */
  --ease-pop: cubic-bezier(0.34, 1.4, 0.64, 1);  /* ③の瞬間だけ。常用しない */

  --shift-sm: 4px;      /* 文言の差し替え・エラー */
  --shift: 8px;         /* トースト・リストの出入り */
  --enter-scale: 0.96;  /* メニュー・ポップオーバー（モーダルは 0.98） */
  --press-scale: 0.97;
}

/* 動きを減らす設定: 移動・拡大をやめ、色と不透明度の変化だけ残す。
   後から書いた animation の指定に負けないよう !important を付ける（スタイルシートの末尾に置いてもよい） */
@media (prefers-reduced-motion: reduce) {
  :root { --shift-sm: 0px; --shift: 0px; --enter-scale: 1; --press-scale: 1; }
  *, *::before, *::after {
    transition-property: color, background-color, border-color, outline-color, opacity, box-shadow, fill, stroke !important;
  }
  /* visibility はこの一覧に足さない。子は親の visibility を受け継ぐので、足すと子が自分の長さで
     hidden→visible を遷移させ、開いた直後のメニュー・ダイアログへの focus() が効かなくなる */
  /* 進み具合・残り時間のバーは情報なので、動きを減らしても進める */
  [role="progressbar"], [role="progressbar"] * { transition-property: transform, opacity !important; }
  /* 移動を含む @keyframes は、不透明度だけの fade-in に差し替える（使ったスニペットのクラスを並べる） */
  .count.tick, .list > li.entering, .done-mark { animation-name: fade-in !important; }
  .done-mark path { animation: none !important; stroke-dashoffset: 0; }
}
@keyframes fade-in { from { opacity: 0; } }
```
JS で動かす箇所（FLIP など）は `matchMedia('(prefers-reduced-motion: reduce)').matches` で分岐し、最終状態を即座に出す。

## 1. hover・押下（全操作要素の土台）

```css
.btn {
  transition: background-color var(--dur-hover) var(--ease-out),
              border-color var(--dur-hover) var(--ease-out),
              color var(--dur-hover) var(--ease-out),
              transform var(--dur-press) var(--ease-out);
}
.btn:hover { background: var(--n-100); }
.btn:active { transform: scale(var(--press-scale)); }
.btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; } /* フォーカスは動かさず即時に出す */
```
押下の縮みは小さいボタンだけ。幅 200px を超える面（カード・行）は縮めず、面のトーンを1段濃くする。

## 2. スイッチ

```css
.switch { transition: background-color var(--dur-state) var(--ease-out); }
.switch::after { transition: transform var(--dur-state) var(--ease-move); } /* left ではなく transform */
.switch[aria-checked="true"]::after { transform: translateX(16px); }
```

## 3. チェック（チェックボックス・タスク完了）

```html
<button class="check" role="checkbox" aria-checked="false">
  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" pathLength="1"/></svg>
</button>
```
```css
.check { transition: background-color var(--dur-state) var(--ease-out), border-color var(--dur-state) var(--ease-out); }
.check path { fill: none; stroke: currentColor; stroke-width: 2; stroke-dasharray: 1; stroke-dashoffset: 1;
              transition: stroke-dashoffset var(--dur-state) var(--ease-out); }
.check[aria-checked="true"] path { stroke-dashoffset: 0; }
/* 完了した行の文字は色だけ沈める。取り消し線は描かずに即時 */
.task[data-done] .title { color: var(--text-3); transition: color var(--dur-state) var(--ease-out); }
```

## 4. タブ・セグメントの下線（選択の移動を見せる）

```css
.tabs { position: relative; }
.tabs .indicator { position: absolute; bottom: 0; left: 0; height: 2px; width: 100px; background: var(--text-1);
  transform-origin: 0 0; transition: transform var(--dur-state) var(--ease-move); }
```
```js
function moveIndicator(tab) {
  const ind = tab.parentElement.querySelector('.indicator');
  ind.style.transform = `translateX(${tab.offsetLeft}px) scaleX(${tab.offsetWidth / 100})`; // width は動かさない
}
```
選択で中身が切り替わらない（フィルタ程度の）タブでも、選択の移動が目で追えるなら採用してよい。

## 5. 文言・アイコンの差し替え（コピー→コピー済み など）

```html
<button class="btn" data-state="idle"><span class="swap"><span class="a">コピー</span><span class="b" aria-hidden="true">コピー済み</span></span></button>
```
```css
.swap { display: inline-grid; }
.swap > * { grid-area: 1 / 1; text-align: center; /* 2つを重ねるので幅が変わらない */
  transition: opacity var(--dur-state) var(--ease-out), transform var(--dur-state) var(--ease-out); }
.swap .b { opacity: 0; transform: translateY(var(--shift-sm)); }
[data-state="done"] .swap .a { opacity: 0; transform: translateY(calc(var(--shift-sm) * -1)); }
[data-state="done"] .swap .b { opacity: 1; transform: none; }
```
戻すのは 1.5–2 秒後。読み上げ用に `role="status"` の領域へ「コピーしました」を入れる。

## 6. ボタンの処理中→完了（非同期の保存・送信）

5 と同じ重ね方で「保存」「（スピナー）」「保存しました ✓」の3つを重ね、`data-state` を idle → pending → done → idle と進める。
- pending は押した直後ではなく **300ms 経っても終わらないときだけ**出す（速い保存でスピナーをちらつかせない）。
- ボタン幅は3つのうち最大で固定される（grid で重ねる）。押せない間は `aria-disabled="true"`。
- done の ✓ は 3 の描画を使い、`--dur-moment` まで。トーストと二重に知らせない（どちらか一方）。

## 7. 入力エラー（場所を確保して出す）

```css
.field { position: relative; padding-bottom: 20px; } /* メッセージの場所を先に確保（下の要素を押し下げない） */
.field .err { position: absolute; left: 0; bottom: 0; opacity: 0; transform: translateY(calc(var(--shift-sm) * -1));
  transition: opacity var(--dur-state) var(--ease-out), transform var(--dur-state) var(--ease-out); }
.field.invalid .err { opacity: 1; transform: none; }
.field input { transition: border-color var(--dur-state) var(--ease-out); }
```
揺らす（shake）のは採用しない。例外は PIN・パスワードのように「全体が間違い」で、指す場所が無いときだけ（1回・`--shift-sm`）。

## 8. トースト

```css
.toast { position: fixed; bottom: 24px; left: 50%; opacity: 0; visibility: hidden;
  transform: translate(-50%, var(--shift));
  transition: opacity var(--dur-exit) var(--ease-exit), transform var(--dur-exit) var(--ease-exit), visibility 0s var(--dur-exit); }
.toast.show { opacity: 1; visibility: visible; transform: translate(-50%, 0);
  transition: opacity var(--dur-enter) var(--ease-out), transform var(--dur-enter) var(--ease-out), visibility 0s; }
```
`display: none` の切り替えでは動かない（`visibility` を遅らせて消す）。連続で出すときはタイマーを張り直す。
読み上げは画面に常にある `role="status"` の領域1つに文言を入れて行う（トースト自体を live region にすると、出入りのたびに読み上げが重なる）。

## 9. メニュー・ポップオーバー

```css
.menu { transform-origin: var(--origin, top left); /* 起点のボタン側から開く */
  opacity: 0; transform: scale(var(--enter-scale)); visibility: hidden;
  transition: opacity var(--dur-exit) var(--ease-exit), transform var(--dur-exit) var(--ease-exit), visibility 0s var(--dur-exit); }
.menu[data-open] { opacity: 1; transform: none; visibility: visible;
  transition: opacity var(--dur-enter) var(--ease-out), transform var(--dur-enter) var(--ease-out), visibility 0s; }
```
キーボード（⌘K 等）で開くコマンドパレットは1日に何十回も開くので、拡大なしの不透明度だけ・`--dur-exit` で開く。

## 10. モーダル（`<dialog>`）

```css
dialog { opacity: 0; transform: scale(0.98);
  transition: opacity var(--dur-exit) var(--ease-exit), transform var(--dur-exit) var(--ease-exit),
              overlay var(--dur-exit) allow-discrete, display var(--dur-exit) allow-discrete; }
dialog[open] { opacity: 1; transform: none;
  transition-duration: var(--dur-enter); transition-timing-function: var(--ease-out); }
@starting-style { dialog[open] { opacity: 0; transform: scale(0.98); } }
dialog::backdrop { background: rgb(0 0 0 / 0); transition: background-color var(--dur-enter) var(--ease-out),
                   overlay var(--dur-enter) allow-discrete, display var(--dur-enter) allow-discrete; }
dialog[open]::backdrop { background: rgb(0 0 0 / .4); }
@starting-style { dialog[open]::backdrop { background: rgb(0 0 0 / 0); } }
```

## 11. 開閉（アコーディオン・「もっと見る」）— 高さを動かしてよい唯一の形

```css
.disclosure { display: grid; grid-template-rows: 0fr; transition: grid-template-rows var(--dur-enter) var(--ease-out); }
.disclosure[data-open] { grid-template-rows: 1fr; }
.disclosure > .inner { overflow: hidden; min-height: 0; padding: 1px; margin: -1px; } /* 中の box-shadow のリング・フォーカスリングを切らない */
.chevron { transition: transform var(--dur-state) var(--ease-out); }
[aria-expanded="true"] .chevron { transform: rotate(180deg); }
```
`height` / `max-height` は動かさない。
`overflow: hidden` は中身の外側に描く線（`0 0 0 1px` のリング・フォーカスリング）まで切る。切り抜き枠を `padding: 1px; margin: -1px` で外へ広げる
（フォーカスリング 2px＋offset 2px を見せたいなら 4px）。12 の行の出入りでも同じ。

## 12. リストの追加・削除

追加（挿入された要素だけ入ってくる。最初の描画では動かさない）:
```css
.list > li.entering { animation: li-in var(--dur-enter) var(--ease-out); }
@keyframes li-in { from { opacity: 0; transform: translateY(calc(var(--shift) * -1)); } }
```
JS で追加した要素にだけ `entering` を付け、`animationend` で外す。

削除（出ていく→残りが詰まる）: 行を 11 の grid で包み、`opacity: 0` と `grid-template-rows: 0fr` を同時に `--dur-exit` で動かして、
`transitionend` で DOM から外す。行の高さを JS で測って FLIP（`transform`）で詰めてもよい。どちらも合計 `--dur-enter` 以内。
行の区切り線は外側の `li` に付け、詰めるための内側の入れ物には付けない（anti-slop-lint R8 が入れ物の線を装飾の区切り線と数えるため）。
reduced-motion では詰める動きをせず、`transitionend` を待たずにすぐ外す。

## 13. 数値の変化（件数・合計）

```css
.count { display: inline-block; font-variant-numeric: tabular-nums; }
.count.tick { animation: tick var(--dur-enter) var(--ease-out); }
@keyframes tick { from { opacity: 0; transform: translateY(calc(var(--shift-sm) * -1)); } }
```
```js
function setCount(el, n) {
  if (el.textContent === String(n)) return; // 変わっていなければ動かさない
  el.textContent = n; el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick');
}
```
数え上げ（0→1,234 と回す）はしない。途中の値は一度も正しくない数字で、金額では特に誤解を生む。初回描画でも動かさない。

## 14. 完了の瞬間（アップロード完了・全タスク完了・送信完了）

1画面に同時に1つだけ。✓ を描き、丸い面を一度だけ少し弾ませる:
```css
.done-mark { animation: pop var(--dur-moment) var(--ease-pop); }
.done-mark path { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw var(--dur-state) var(--ease-out) 120ms forwards; }
@keyframes pop { from { transform: scale(0.9); opacity: 0; } }
@keyframes draw { to { stroke-dashoffset: 0; } }
```
紙吹雪・パーティクル・画面全体の演出は使わない。

## 15. ドラッグ＆ドロップ

```css
.dropzone { transition: background-color var(--dur-hover) var(--ease-out), border-color var(--dur-hover) var(--ease-out); }
.dropzone.over { background: var(--accent-tint); border-color: var(--accent); } /* 受け付ける状態を面と線の色で */
.item.dragging { transform: scale(1.02); box-shadow: var(--shadow-float); } /* ドラッグ中は浮いた層 */
```
`dragenter` / `dragleave` は子要素でも発火するので、カウンタで出入りを数えて `.over` を付け外しする。

## 16. 読み込み→内容

スケルトンの面は動かさない（または不透明度をゆっくり往復させるだけ）。内容が来たらスケルトンと内容を同じ場所で
`opacity` だけ `--dur-state` で入れ替える。読み込みが 300ms 未満で終わるならスケルトン自体を出さない。

## 17. ボトムシート（モバイルの追加・選択）

画面の下端から出るので、移動量は 40px の制限ではなくシートの高さそのもの。長さは②。
```css
.sheet { position: fixed; inset: auto 0 0 0; transform: translateY(var(--sheet-from, 100%)); opacity: 0; visibility: hidden;
  transition: transform var(--dur-exit) var(--ease-exit), opacity var(--dur-exit) var(--ease-exit), visibility 0s var(--dur-exit); }
.sheet-layer.open .sheet { transform: none; opacity: 1; visibility: visible;
  transition: transform var(--dur-enter) var(--ease-out), opacity var(--dur-enter) var(--ease-out), visibility 0s; }
.backdrop { opacity: 0; transition: opacity var(--dur-exit) var(--ease-exit); }
.sheet-layer.open .backdrop { opacity: 1; transition: opacity var(--dur-enter) var(--ease-out); }
@media (prefers-reduced-motion: reduce) { :root { --sheet-from: 0%; } } /* 滑らせず、不透明度だけで出す */
```
開いたら入力欄へフォーカスを移し、Esc と背景のタップで閉じる。

## 18. スワイプで削除（行を左へ）

指に追従している間は transition を切って `transform` を直接書く（ユーザーが動かしている動きなので区分の長さは関係ない）。
離したら、しきい値を超えていれば行を画面外へ送りながら 12 の形で詰め（同時に `--dur-exit`）、超えていなければ `--dur-enter` で元に戻す。
```js
row.addEventListener('pointerdown', (e) => { x0 = e.clientX; row.setPointerCapture(e.pointerId); row.style.transition = 'none'; });
row.addEventListener('pointermove', (e) => { if (x0 == null) return; dx = Math.min(0, e.clientX - x0); row.style.transform = `translateX(${dx}px)`; });
row.addEventListener('pointerup', () => { row.style.transition = ''; x0 = null;
  if (dx < -88) removeRow(li); else row.style.transform = ''; });
```
行には `touch-action: pan-y` を付け、縦スクロールを殺さない。スワイプはキーボードで届かないので、Delete キーやメニューからも削除できるようにする。
削除したら取り消しのトースト（8）を出す。

## 19. 方向のある切り替え（ステップ・月送り・一覧→詳細・タブの中身）

入るほうだけを動かし、出るほうは即時に消す（2枚を重ねて動かさない）。連打されたらアニメーションを付け直して最新だけ動かす。
```css
.view.enter { animation: view-in var(--dur-enter) var(--ease-out); }
@keyframes view-in { from { opacity: 0; transform: translateX(calc(var(--dir, 1) * var(--shift))); } }
```
```js
function go(next, dir) { // dir: 進む 1 / 戻る -1
  current.hidden = true; next.hidden = false;
  next.style.setProperty('--dir', dir);
  next.classList.remove('enter'); void next.offsetWidth; next.classList.add('enter');
  current = next;
}
```
reduced-motion では `--shift` が 0 になり、opacity だけが残る。

## 20. 並べ替え（FLIP）

位置を測る → DOM を並べ替える → 元の位置から 0 へ戻す。どの並べ替えも同じ関数で済む。
```js
function flip(container, mutate) {
  const items = [...container.children];
  const before = new Map(items.map((el) => [el, el.getBoundingClientRect()]));
  mutate();
  if (reduced() || items.length > 20) return; // 動く行が多いときは即時
  for (const el of container.children) {
    const a = before.get(el); if (!a) continue;
    const b = el.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
    if (!dx && !dy) continue;
    el.style.transition = 'none'; el.style.transform = `translate(${dx}px, ${dy}px)`;
    el.offsetWidth;
    el.style.transition = 'transform var(--dur-enter) var(--ease-move)'; el.style.transform = '';
  }
}
```

## 21. 横の開閉（サイドバーの折りたたみ）

```css
.shell { display: grid; grid-template-columns: 200px 1fr; transition: grid-template-columns var(--dur-enter) var(--ease-move); }
.shell.collapsed { grid-template-columns: 56px 1fr; }
.nav-label { transition: opacity var(--dur-exit) var(--ease-exit); white-space: nowrap; }
.shell.collapsed .nav-label { opacity: 0; }
```
`width` は動かさない。折りたたんだ状態ではアイコンに `aria-label` かツールチップ（7 と同じ遅延）を付ける。

## 22. 拡大して開く（画像のライトボックス）

開いた後の位置に置いてから、元の小さい画像の位置・大きさへ transform で戻し、0 へ動かす。閉じるときは逆。
```js
function zoomFrom(thumb, big) {
  const a = thumb.getBoundingClientRect(), b = big.getBoundingClientRect();
  big.style.transformOrigin = '0 0';
  big.style.transition = 'none';
  big.style.transform = `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`;
  big.offsetWidth;
  big.style.transition = 'transform var(--dur-enter) var(--ease-move)';
  big.style.transform = '';
}
```
背景は opacity だけ。reduced-motion では拡大せず opacity で出す。

## 23. 新着の知らせ（読んでいる場所を動かさない）

届いたものはすぐに一覧へ入れず、上端に「N件の新着」を ② で出す（8 のトーストと同じ出入り）。
押されたら先頭へ入れ（12 の行の追加）、一覧の先頭までスクロールする。件数が増えたら 13 の差し替え。

## 24. トーストを重ねる

最大3つ。新しいものを一番下に入れ（8 の入り方）、上のものは 20 の FLIP で詰める。4つ目が来たら一番古いものを出す（8 の出方）。
それぞれのタイマーは独立させ、hover・フォーカスしている間は止める。
