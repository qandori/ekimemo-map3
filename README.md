# 駅メモマップ3

日本全国の駅・廃駅・路線を、ボロノイ図と近傍順位エリアで探索できる非公式のファンツールです。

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

## データと地図

- 駅・路線データ: [Seo-4d696b75/station_database](https://github.com/Seo-4d696b75/station_database)（[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ja)、本サイト用に加工）
- 背景地図: [OpenStreetMap](https://www.openstreetmap.org/copyright) / [CARTO](https://carto.com/attribution/)

駅・路線データの正確性・完全性・最新性は保証されません。経路案内や安全に関わる用途には使用しないでください。

公開されているソースコード自体に、上記データライセンスが自動的に適用されるものではありません。
