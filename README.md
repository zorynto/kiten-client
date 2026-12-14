<p align="center">
  <img src="./assets/banner.svg" alt="Zorynto Kiten 公式 TypeScript クライアント" width="100%" />
</p>

<p align="center">
  <a href="https://zorynto.com/docs/api/parse">API リファレンス</a> ·
  <a href="https://zorynto.com/playground">Playground</a> ·
  <a href="https://app.zorynto.com/signup">無料 API キー取得（月 1,000 件）</a> ·
  <a href="https://zorynto.com/pricing">料金プラン</a>
</p>

## 概要

`@zorynto/kiten-client` は、日本の住所を分解・検証・ジオコーディング・指紋付与する **[Zorynto Kiten API](https://zorynto.com/models/kiten)** 向けの軽量 TypeScript クライアントです。外部ランタイム依存を持たず、Node.js・ブラウザ・エッジ環境でそのまま動作します。

<p align="center">
  <img src="./assets/flow.svg" alt="Kiten Client 処理フロー" width="100%" />
</p>

## 主な特徴

- **重複排除と空行スキップ**: `parseMany()` は同一住所を 1 回だけ送信し、空文字は送信しません。
- **レート制限と自動リトライ**: プラン上限（RPS）に合わせた制御と、`429` / `503` / 一時通信エラー時の `Retry-After` 対応リトライを備えています。
- **安全な座標処理**: 座標が見つからない場合に返る `0, 0` は自動的に `null` へ変換し、誤った座標の書き込みを防ぎます。
- **2種類の指紋に対応**: 戸別一致の「住所の指紋（`fingerprint`）」と、建物・土地単位の「地番の指紋（`parcelFingerprint`）」をそのまま扱えます。
- **日本語エラーメッセージ**: `describeError()` でエンドユーザー向けの日本語メッセージへ変換できます。

## 実測の入出力例（Before / After）

Kiten API の実測応答をもとにした代表例です（誤統合を防ぐため、不確実な行は座標を空欄にし `要確認` として返します）。

| 種別 | 入力住所 | 正規化住所（出力） | 郵便番号 / 緯度・経度 | 検証レベル・判定 | 2種類の指紋 |
|---|---|---|---|---|---|
| **旧市名の自動補正** | `静岡県清水市入江岡町15-20` | `静岡県静岡市清水区入江岡町15-20` | `4240839`<br>`35.011463, 138.479385`（`abr_meter`） | **L5**（通過） | 住所: `29d423700c99f541`<br>地番: `472c2dad793e7d50` |
| **建物・棟・部屋付き** | `東京都品川区東品川2-2-20 サクラレジデンスA棟101号室` | `東京都品川区東品川2-2-20 サクラレジデンスA棟の101号室` | `1400002`<br>`35.621868, 139.750229`（`abr_meter`） | **L5**（通過） | 住所: `317f7d121e3e0291`<br>地番: `9756262a05806a40` |
| **人の確認へ回す例** | `静岡県浜北市貴船3000番地` | `静岡県浜松市浜名区貴船3000番地`（旧市名のみ補正） | 座標なし（**空欄**・`0,0` は返さない） | **L2 · 要確認** | 町字未一致のため目視確認対象 |

## 使い方

```ts
import { createClient, describeError, KitenError } from "./src/index.ts";

const client = createClient({
  apiKey: process.env.KITEN_API_KEY ?? "",
  rps: 2, // Developer: 2 / Starter: 5 / Growth: 20 / Business: 50
});

try {
  const res = await client.parse("東京都渋谷区道玄坂二丁目10-7 スカイビル5階502号室");
  console.log({
    normalized: res.normalized,
    level: res.level,
    location: res.location,
    fingerprint: res.fingerprint,
    parcelFingerprint: res.parcelFingerprint,
  });
} catch (err) {
  if (err instanceof KitenError) {
    console.error(describeError(err));
  }
}
```

### 複数住所の一括処理

```ts
const outcomes = await client.parseMany(
  ["東京都千代田区永田町1-7-1", "東京都千代田区永田町1-7-1", ""],
  {
    onProgress: (done, total) => console.log(`${done} / ${total}`),
  }
);
```

## 共通出力項目（`OUTPUT_FIELDS`）

| 項目 ID | 日本語ラベル | 内容 |
|---|---|---|
| `normalized` | 正規化した住所 | 表記ゆれ・旧市町村名を補正した住所 |
| `prefecture` / `city` / `ward` / `town` / `block` | 都道府県〜丁目・番地・号 | 階層ごとに分解した要素 |
| `building` / `floor` / `room` | 建物名・階・部屋 | 建物関連の要素 |
| `zip` / `jis` | 郵便番号・全国地方公共団体コード | 住所から取得できた値 |
| `lat` / `lon` / `precision` / `approx` | 緯度・経度・座標の精度・種類 | 未確定時は `null`（代表点は「代表点」） |
| `level` / `reason` / `review` | 検証レベル・理由・要確認 | `L1`〜`L5` と閾値未満の「要確認」判定 |
| `fingerprint` / `parcelFingerprint` | 住所の指紋・地番の指紋 | 名寄せ用の 16 桁ハッシュ |

## テストと型検査

```bash
npm install
npm run check
```

## 関連リンク

- [Zorynto 公式アドオン一覧](https://github.com/zorynto)
- [コード不要で CSV を一括処理（Pay-As-You-Go）](https://app.zorynto.com/payg)
- [セキュリティ・プライバシー方針](https://zorynto.com/security)

## ライセンス

[MIT License](./LICENSE)
