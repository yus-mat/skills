# skills

Agent skills by [@yus-mat](https://github.com/yus-mat).

## Skills

<!-- SKILLS:START -->

- **anti-slop-ui-design** — UI/UXデザイン全般で使う。
- **micro-interaction-design** — UIにマイクロインタラクション（操作への反応・状態変化の動き）を設計して足すときに使う。
- **refined-ui-design** — UIをモダンで洗練されたクリスプな見た目にしたいときに使う。
- **ui-taste-interview** — UIに「テイスト（作り手の好み・方向性）」を足すスキルを作りたいときに使う。

<!-- SKILLS:END -->

Maintainer-only material (pressure tests, trial logs) lives in `maintenance/<skill>/`, outside the skill folders, so `npx skills add` does not install it.

Regenerate the list above from each skill's `SKILL.md` frontmatter:

```
python3 scripts/gen-readme.py
```

The linters under each skill's `scripts/` need `playwright-core` and a system Chrome. In this repo, run `npm install` once at the root; in an installed skill, run `npm install` inside its `scripts/`.

## anti-slop-ui-design

UI を新規に作るとき、または既存を直すときに発動するデザインスキル。日本語で書かれている。

装飾を盛る前に違反リストへ照らして設計し、出力前に自己監査する。ルールは二層構造:
**A. 絶対ルール**（装飾アイブロウ、本文の等幅、見出しの太さ超過、ディスプレイのイタリック、
同一要素への border＋影、ピル先頭の装飾ドット、未承認アイコン）は見つけた時点で違反。
**B. カウントして正当化**（区切り線、箱の入れ子、過剰テキスト、バリアント間のスロット使い回し）は
個数と残す理由を成果物の末尾に列挙する。

しきい値は `B'` 節にキャリブレーション済みの既定値を持ち、★ブランド依存の4項目
（字間・見出し太さ上限・区切り線本数・カード総数目安）だけ自チームの基準に差し替える。

完成前チェックは機械判定とモデル判定に分かれる。前者はレンダリング後の実スタイルを
Chrome 経由で検査するリンターが担当し、R1/R2/R3/R4/R5/R7/R8/R9b と L5（等分ボックス信号）を
決定論的に数える:

```
node anti-slop-ui-design/scripts/anti-slop-lint.mjs <url|htmlファイル> [...]
```

hard violation が1件でもあれば exit 1 なので、フックや CI のゲートに使える
（Node 18+、`playwright-core`、system Chrome が必要。準備は `scripts/` で `npm install`。詳細は `anti-slop-ui-design/scripts/README.md`）。
装飾か機能かの区別（R1）、言い直し（R10）、バリアントの使い回し（R11）など、
数えるだけでは裁けない項目はモデル側のチェックリストに残してある。

付属リファレンス:

- `references/approved-icons.md` … アイコンの承認基準（既定: Phosphor Regular）

メンテ用（リポジトリだけにあり、インストールされない）: `maintenance/anti-slop-ui-design/` の
`pressure-tests.md`（スキルを鍛える負荷テストのお題）と `log.md`（見つけた抜け道と対策の記録）。

### Install

```
npx skills add yus-mat/skills@anti-slop-ui-design
```

## refined-ui-design

anti-slop-ui-design の対になるテイストのスキル。日本語で書かれている。anti-slop が「やってはいけないこと（床）」を
扱うのに対し、こちらは「モダンで洗練されたクリスプな見た目（天井）」の基準を与える。方向（高密度・余白広め・
エディトリアル等）は特定せず、どの方向でも効く規律を書いてある。

- **A. クリスプの原則**（端を立てる・値はトークンからだけ・タイポで階層・無彩色の段階＋アクセント1色・
  余白の強弱・光学調整・状態の作り込み・短い動き。動きの詳細は micro-interaction-design）
- **B. 既定トークン**（文字サイズ・字間・ウェイト・余白・角丸・ヘアライン・ニュートラル・影など。★はブランド依存）
- **C. 禁止される言い訳**（「この1箇所だけトークン外」「浮いた層だから大きい影」等）と解決策
- **D. 手順**: 方向を1行で書き、トークン表を先に書き出してから組む

anti-slop のルール5（同一要素に border＋影 禁止）とは矛盾しない。通常の面はヘアラインか面のトーン差で区切り、
影は浮いた層（メニュー・モーダル等）だけに使う。

完成前チェックには専用のリンターがある。角丸・ウェイト・文字サイズの種類数、浮いた層以外の影、書体の数を
violation として、余白スケール外・字間・有彩色・tabular 数字・行長を candidate として数える:

```
node refined-ui-design/scripts/refined-lint.mjs <url|htmlファイル> [...]
```

（anti-slop と同じく Node 18+、`playwright-core`、system Chrome が必要。準備は `scripts/` で `npm install`）

付属リファレンス:

- `references/fonts.md` … 書体の選定条件と候補（Inter・無指定は既定にしない）

メンテ用（リポジトリだけにあり、インストールされない）: `maintenance/refined-ui-design/` の
`pressure-tests.md`（違反ゼロでも凡庸になりやすいお題と合格条件）と `log.md`（見つけた抜け道と対策の記録）。

### Install

```
npx skills add yus-mat/skills@refined-ui-design
```

## ui-taste-interview

anti-slop-ui-design と refined-ui-design に「テイスト（作り手の好み・方向性）」を足すためのスキル。日本語で書かれている。
2つのスキルは方向を持たないので、整って洗練されていても誰が作っても同じ顔になる。このスキルはプロダクトの作り手に
テイストを聞き取り、**そのプロダクトのリポジトリに `.claude/skills/taste-<名前>/`** を生成する。既存の2スキルは変更しない。

- **聞き取り**: まずプロダクトの既存のブランド資産（ロゴ・色・書体・今の画面）を聞き、次に好き3つ・嫌い2つの参照と「どこが」を集め、方向の1行・★トークンの上書き・署名的な手（3〜5個、値つき）・
  やらないこと、の4種に翻訳する。形容詞のままは残さない
- **比較描画**: 同じお題を「anti-slop＋refined だけ」と「＋下書きテイスト」で描画して並べ、作成者の指摘で直す。
  2本のお題で「効いている」と言われるまで生成しない
- **上書き範囲**: 既存スキルの★項目（書体・文字サイズ・角丸・ニュートラル・アクセントなど）だけ。固定値と anti-slop の
  A ルールは破らない。テイストの大半は、既存スキルが規定していない構図・主役の作り方・画像の扱い・文言の声で出す
- **発動**: 生成された `taste-<名前>` はプロジェクト用スキルなので、そのプロジェクトのUIタスクだけで発動する。
  プロダクトと一緒にコミットされ、ブランドが変われば同じリポジトリで直す。このスキルの配布リポジトリには置かない

付属リファレンス:

- `references/taste-template.md` … 生成するテイストスキルと聞き取りログの雛形
- `references/comparison-briefs.md` … 比較描画のお題と `compare.html` の雛形

メンテ用（リポジトリだけにあり、インストールされない）: `maintenance/ui-taste-interview/log.md`（試走で見つけた抜け道と対策の記録）。

### Install

```
npx skills add yus-mat/skills@ui-taste-interview
```

## micro-interaction-design

UI にマイクロインタラクション（操作への反応・状態変化の動き）を設計して足すスキル。日本語で書かれている。
anti-slop-ui-design・refined-ui-design と併用し、UI を作るたびに常駐で効くほか、「動きがなくて味気ない」
「マイクロインタラクションを追加して」と言われたときは既存画面を走査して候補を洗い出す。既定の強さは控えめ・機能的。

- **A. どこに動きを足すか**: 画面の状態が変わる箇所（きっかけ）を全部挙げ、7行の表で採否を決める。
  押した場所の中で完結する変化は短く、押した場所の**外**で起こる変化（トースト・行が詰まる・離れた件数）は
  「どこから来てどこへ行ったか」を見せる。登場演出・カードの浮き上がり・無限ループは付けない
- **B. トークン**: 区分ごとの長さ（即時反応 ≤200ms／出入り ≤300ms／1回きりの瞬間 ≤400ms）・イージング・移動量・拡大率。
  動かすのは opacity・transform・色だけ（高さは開閉と行の出入りの `grid-template-rows` だけ）
- **C. 禁止される言い訳**（「リッチにと言われたので登場演出」「エラーなので揺らした」「合計金額を数え上げ」等）
- **D. 手順**: 成果物の末尾に**動きの台帳**（箇所・きっかけ・採否・トークン）を必ず付ける

refined-ui-design の原則8（動き）は、このスキルの区分に合わせて「即時反応 200ms 以下」から区分別の上限に変えてある。

完成前チェックには専用のリンターがある。レイアウトのプロパティを動かす・400ms 超・reduced-motion の分岐なし・
フォーカスで見た目が変わらない、を violation として、hover/押下の変化なし・瞬間切替・無限ループ・登場演出・
出入りの動きが無い通知などを candidate として数える。hover / active / focus-visible は Chrome の状態を強制して実測する:

```
node micro-interaction-design/scripts/motion-lint.mjs <url|htmlファイル> [...]
```

（Node 18+、`playwright-core`、system Chrome が必要。準備は `scripts/` で `npm install`）

付属リファレンス:

- `references/snippets.md` … 採用した箇所の実装例（スイッチ・チェック・タブの下線・トースト・メニュー・モーダル・開閉・
  リストの出入り・数値の変化・完了の印・ボトムシート・スワイプで削除・方向のある切り替え・並べ替え（FLIP）・
  サイドバーの折りたたみ・画像の拡大・新着の知らせ・トーストの重なりなど24種。reduced-motion 込み）

メンテ用（リポジトリだけにあり、インストールされない）: `maintenance/micro-interaction-design/` の
`pressure-tests.md`（お題と合格条件）と `log.md`（スキルなし／ありの比較と見つけた抜け道の記録）。

### Install

```
npx skills add yus-mat/skills@micro-interaction-design
```

## License

MIT
