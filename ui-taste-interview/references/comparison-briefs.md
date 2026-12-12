# 比較描画のお題（comparison-briefs）

D-5・D-7 で「テイストなし (a)／あり (b)」を並べるお題。refined の pressure-tests は「凡庸になりやすい」題材だが、
こちらは**テイストの差が出やすい**題材を選んでいる。作成者のプロダクトに近いものを1本目に、性格の違うものを2本目にする。

## 使い方
1. お題を選び、内容と文言を先に決める（(a) と (b) で同じものを使う。差はテイストだけにする）。
2. (a) は anti-slop-ui-design＋refined-ui-design だけで作る。手を抜かない（各スキルの完成前チェックを通す）。
3. (b) は (a) と同じ内容に、下書きテイストを足して作る。
4. 両方を両リンターに通す。(b) の violation はゼロにしてから見せる。
5. 下の雛形で `compare.html` を作り、作成者に見せる。

## お題一覧

| # | お題 | テイストが出る場所（ここで差がなければ署名的な手を見直す） |
|---|------|----------------------------------------------------------|
| 1 | プロダクトの紹介ページの最初の1画面（見出し・説明・主要操作・画像1枚） | 主役の作り方、見出しの書体とスケール、画像の扱い、構図の重心 |
| 2 | 読み物ページ（記事の見出し・メタ情報・本文3段落・引用・図1つ） | 本文と見出しの書体、行長と余白、図版の扱い、文言の声 |
| 3 | 業務アプリの一覧画面（フィルタ・12行の表・詳細パネル） | 密度、面のトーン差の置き方、数値の見せ方、アクセントの使い道 |
| 4 | 空状態＋最初の操作（項目ゼロの画面からの1歩目） | 文言の声、図やイラストの扱い、余白の取り方、主要操作の置き方 |
| 5 | 設定画面（ナビ・プロフィール・通知・危険操作） | 構図、セクションの区切り方、ラベルの書き方。地味な画面でもテイストが残るかを見る |

2本目の選び方: 1本目が見せる画面（1・2）なら、2本目は使う画面（3・5）。逆も同じ。
地味な画面でテイストが消えるなら、署名的な手が飾りに偏っている。

## compare.html の雛形

```html
<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>比較: <お題> — <テイスト名></title>
<style>
  body { margin: 0; font: 13px/1.5 system-ui, sans-serif; background: #f4f4f4; }
  .row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 16px; height: calc(100vh - 32px); box-sizing: border-box; }
  figure { margin: 0; display: grid; grid-template-rows: auto 1fr; gap: 8px; min-height: 0; }
  figcaption { color: #555; }
  iframe { width: 100%; height: 100%; border: 1px solid #ddd; background: #fff; }
</style>
</head>
<body>
<div class="row">
  <figure><figcaption>(a) anti-slop＋refined だけ</figcaption><iframe src="a.html"></iframe></figure>
  <figure><figcaption>(b) ＋ <テイスト名>（下書き 第<N>回）</figcaption><iframe src="b.html"></iframe></figure>
</div>
</body>
</html>
```

（compare.html は比較用の枠なので、リンターにかけるのは a.html と b.html だけ）

## ログ（抜け道→対策）
試走で見つけた抜け道と、それを塞いだ SKILL.md の項目を記録する。
