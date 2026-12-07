# skills

Agent skills by [@yus-mat](https://github.com/yus-mat).

## Skills

<!-- SKILLS:START -->

- **anti-slop-ui-design** — UI/UXデザイン全般で使う。
- **product-ux-design** — 画面・機能・LPを作る前に、何を主役にするかを決める情報設計のヒアリングに使う。
- **refined-ui-design** — UIをモダンで洗練されたクリスプな見た目にしたいときに使う。

<!-- SKILLS:END -->

Regenerate the list above from each skill's `SKILL.md` frontmatter:

```
python3 scripts/gen-readme.py
```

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
（Node 18+、`playwright-core`、system Chrome が必要。詳細は `anti-slop-ui-design/scripts/README.md`）。
装飾か機能かの区別（R1）、言い直し（R10）、バリアントの使い回し（R11）など、
数えるだけでは裁けない項目はモデル側のチェックリストに残してある。

付属リファレンス:

- `references/approved-icons.md` … アイコンの承認基準（既定: Phosphor Regular）
- `references/pressure-tests.md` … スキルを鍛える負荷テストのお題

### Install

```
npx skills add yus-mat/skills@anti-slop-ui-design
```

## refined-ui-design

anti-slop-ui-design の対になるテイストのスキル。日本語で書かれている。anti-slop が「やってはいけないこと（床）」を
扱うのに対し、こちらは「モダンで洗練されたクリスプな見た目（天井）」の基準を与える。方向（高密度・余白広め・
エディトリアル等）は特定せず、どの方向でも効く規律を書いてある。

- **A. クリスプの原則**（端を立てる・値はトークンからだけ・タイポで階層・無彩色の段階＋アクセント1色・
  余白の強弱・光学調整・状態の作り込み・短い動き）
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

付属リファレンス:

- `references/fonts.md` … 書体の選定条件と候補（Inter・無指定は既定にしない）
- `references/pressure-tests.md` … 違反ゼロでも凡庸になりやすいお題と合格条件

### Install

```
npx skills add yus-mat/skills@refined-ui-design
```

## product-ux-design

anti-slop-ui-design（床）と refined-ui-design（天井）の前に使う、情報設計のヒアリングのスキル。日本語で書かれている。
画面の主役を決める情報（誰が・何をしに来て・何ができたら成功か）は依頼者のほうが持っているので、描く前に聞いて、
答えをブリーフにまとめて UI スキルに渡す。**このスキル自体は描かない**（サイズ・配置・色・密度は書かない）。

- **A. 聞くかどうか**: 誰・主タスク・成功の定義のどれかが依頼から引用できず、質問できるときだけ聞く。
  「おまかせ」なら推奨を仮定として明記して進む。文言修正などの小改修では使わない
- **B. 聞き方**: 1回に1問、最大3問。選択肢ごとに「選ぶと主役が何になるか」と推奨を付ける。LP は CTA の行き先・対象・証拠の有無を聞く
- **C. 渡すもの**: ブリーフ（誰・状況・主タスク・成功の定義・制約・仮定）と、主役1つ・脇役4つまで・出さないもの（行き先つき）
- **D. モード**: ① 描く前 ② 仕様→IA ③ 課題の壁打ち

付属リファレンス:

- `references/examples.md` … 請求管理SaaS・家計簿アプリ・店舗向けLP の、聞いたことと渡したブリーフの記入例
- `references/pressure-tests.md` … 聞くべき／聞かずに進むべきお題と合格条件、テストのログ

### Install

```
npx skills add yus-mat/skills@product-ux-design
```

## License

MIT
