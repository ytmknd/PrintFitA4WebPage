# E2Eサンプルページと期待結果

各サンプルページについて、**見たまま優先モード**と**テキスト保持モード**それぞれの期待結果を定義する(§16.3)。
実際の自動検証は `e2e/tests/sample-pages.spec.ts` で行う。

| # | ファイル | ねらい | 見たまま優先モードの期待結果 | テキスト保持モードの期待結果 |
|---|---|---|---|---|
| 01 | long-article.html | 長文記事の分割 | 見出し直前・段落間で分割され、複数ページ生成。要素の途中で切れない | ネイティブ改ページで複数ページ生成。全文が選択可能なテキストとしてPDFに含まれる |
| 02 | fixed-header.html | 固定ヘッダー | ヘッダーが通常配置に変換され、各ページで重複表示されない | 印刷時にfixedがページ毎に繰り返されないよう変換される。テキストは保持 |
| 03 | wide-table.html | 横長テーブル | 表全体が画像として縮小配置される(はみ出し/縮小いずれかの扱い) | `max-width:100%`縮小が適用され、はみ出し警告が出る場合がある。セル内テキストは選択可能 |
| 04 | large-image.html | 低解像度画像 | 画像が引き伸ばされているため「解像度不足」警告が出ることを想定 | 画像はそのまま埋め込まれる。解像度警告の対象外(テキストモードでは非対象) |
| 05 | css-grid.html | CSS Gridの再現 | Gridレイアウトがそのまま画像化されるため見た目は忠実 | Grid用CSSを保持するため概ね再現されるが、印刷ページ跨ぎでの列崩れの可能性あり |
| 06 | flexbox.html | Flexboxの再現 | 画像化のため見た目は忠実 | Flex用CSSを保持。折り返し後のレイアウトは画面幅設定に依存 |
| 07 | sticky-element.html | sticky要素 | 通常配置に変換され重複表示されない | fixedElementHandling相当の変換を適用。テキストは保持される |
| 08 | web-font.html | Webフォント | `document.fonts.ready`待機後に撮影するためフォントが反映される(要インターネット接続) | フォントCSSは外部URLのまま(絶対URL化)保持。取得に失敗すると代替フォント表示になる |
| 09 | lazy-images.html | 遅延読み込み画像 | 自動スクロールにより`loading="lazy"`画像が読み込まれてから撮影される | 同様に自動スクロール後にDOMを取得するため、遅延画像のsrcも反映される |
| 10 | iframe-embed.html | iframe | iframe内の描画結果も含めて画像化される | iframe要素はDOMに残るが、再構成後の別ドキュメントではiframe内スクリプトは実行されないため中身が表示されない場合がある(README §10の制限参照) |
| 11 | svg-graphics.html | インラインSVG | 画像化されるため忠実に再現 | インラインSVGはDOMの一部としてそのまま保持され、比較的再現性が高い |
| 12 | canvas-drawing.html | canvas描画 | 描画結果がそのまま画像化される | canvasの描画内容はDOMのテキストとしては存在しないため再現不可(低再現性警告の一因になりうる) |
| 13 | code-block.html | コードブロック | `<pre>`の前後で分割され、コード内部では分割されない | `break-inside: avoid`によりコードブロック内で改ページされにくい。コード全文がテキストとして保持される |
| 14 | tall-single-element.html | 印刷可能領域超の単一要素 | 設定(`shrink`/`split`/`warn`)に応じて縮小・複数ページ分割・警告のいずれかで扱われる | 単一要素が複数ページにまたがって自然に分割される(ネイティブページネーション) |
| 15 | print-media-conflict.html | 対象サイトの@media print崩れ | screen状態を撮影するため`@media print`の影響を受けず、画面表示どおりに出力される | `@media print`ブロックを除去(隔離)するため、対象サイト側の印刷崩れの影響を受けない |
| 16 | background-important.html | 背景色/背景画像 | `printBackground`設定オンで背景グラデーションがそのまま出力される | 同様に背景CSSを保持。`printBackground`オフの場合は背景が印刷されない |
| 17 | difficult-page-breaks.html | 分割困難なページ | 大きな余白が少ないため、段落境界などの低優先度候補や機械的切断にフォールバックする場合がある | ブロック要素の`break-inside:avoid`に従うため、密着した`<p>`要素の内部では分割されにくい |

## 実行方法

```bash
npm run build
npm run playwright:install
npm run test:e2e
```

E2Eテストは実サーバー(`packages/server/dist`)と本番ビルド済みクライアントを起動して実行する。
`fixtures/08-web-font.html` はGoogle Fonts CDNへの実際のアクセスを伴うため、インターネット接続がない環境では
フォント関連のアサーションのみスキップされる可能性がある。
