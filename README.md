# 駅メモマップ3

本サイトは「駅メモ！」の公式サイト・公式ツールではなく、株式会社モバイルファクトリーおよび関係各社とは関係ありません。

## 主な機能

- 日本全国の駅・廃駅と路線の表示
- 最寄り駅のボロノイ図
- 選択した駅が近い順で1〜21位以内になる領域の厳密計算
- ドラッグできるピンから近い順に1〜21駅を表示

## 開発

Node.js 22.13以降を使用します。

```bash
npm ci
npm run dev
```

GitHub Pages用の静的ファイルは次のコマンドで生成できます。

```bash
npm run build:github
```

GitHub Pages の公開ビルドには、リポジトリの Actions シークレット `CARTO_BASEMAP_KEY` を設定します。キーは公開ページのブラウザーからも見えるため、CARTO のダッシュボードで公開先のホスト（例 `username.github.io`）に利用を制限してください。ローカルの静的ビルドでも CARTO を表示するには、`VITE_CARTO_BASEMAP_KEY` にローカル用のキーを設定します。

## データと地図

- 駅・路線データ: [Seo-4d696b75/station_database v20260731](https://github.com/Seo-4d696b75/station_database/tree/v20260731)（[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ja)）。駅データは表示用の項目を抽出・整形し、路線形状は点を間引き、座標を丸めています。路線形状の原典は国土交通省の[国土数値情報（鉄道データ）](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2023.html)（2008年・2017年版、配布元で加工）です。詳細は[データの出典](public/data/credits.html)を参照してください。
- 背景地図: [CARTO Positron](https://carto.com/basemaps/) / OpenStreetMap（API キーは実行環境で設定。未設定時は国土地理院の淡色地図を使用）

駅・路線データの正確性・完全性・最新性は保証されません。経路案内や安全に関わる用途には使用しないでください。

公開されているソースコード自体に、上記データライセンスが自動的に適用されるものではありません。
