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
