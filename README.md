# skills

Agent skills by [@yus-mat](https://github.com/yus-mat).

## Skills

<!-- SKILLS:START -->

- **anti-slop-ui-design** — 画面・ページ・コンポーネントのUI/UXを新規に作る、または既存を直すときに使う。
- **design-tally** — Count banned design patterns in UI work and report the tally before presenting anything.

<!-- SKILLS:END -->

Regenerate the list above from each skill's `SKILL.md` frontmatter:

```
python3 scripts/gen-readme.py
```

## design-tally

A counting pass for UI work, not a taste guide.

Most anti-slop skills state principles. Principles get evaded one justification at a time —
each instance looks defensible on its own, and nobody adds them up. This skill makes the
evasion visible by forcing a tally before any design work is presented.

It bans eleven specific patterns, each with a detection rule precise enough to count:
tracked all-caps eyebrows, monospace on prose, 700+ heading weights, italic display type,
border and shadow on one element, a dot leading a pill label, Lucide icons, excess dividers,
excess container cards, excess text, and the same slot repeated across variants that are
presented as distinct.

Ships with a dependency-free Python linter covering six of the rules on CSS, SCSS, HTML,
JSX/TSX and Tailwind:

```
python3 design-tally/scripts/tally.py <path> [--json] [--quiet]
```

Exit code is 1 only when a provable rule has a hit, so it can gate a hook or a CI step.

### Install

```
npx skills add yus-mat/skills@design-tally
```

### Make it yours

The rule list is one person's set of tells. Fork it and edit the tables in `SKILL.md` —
the only requirement is that a new rule states a condition specific enough to count.
Anything you cannot count belongs in a principles skill instead.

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

## License

MIT
