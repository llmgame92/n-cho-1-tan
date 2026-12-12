# 運営の手順（緊急停止・ロールバック・申し出への対応）

公開中の2つのサイトを運営するための手順です。コマンドはすべて**リポジトリのルートで1行ずつ打てば動く形**で書いています
（フォルダを移るものは `( … )` で囲み、打ち終わるとルートに戻ります）。
Cloudflare へのログイン（`(cd online && npx wrangler login)`）が済んでいて、`online/` で `npm ci` をしてある前提です。
wrangler は `online/package-lock.json` で固定した版（4.173.1）を `npx` で使います（ルートで `npx wrangler` を打つと、別の版を取りに行くので使わない）。

| サイト | Cloudflare の名前 | 中身 |
|---|---|---|
| 1台で遊ぶ版 https://n-cho-1-tan.pages.dev | Pages プロジェクト `n-cho-1-tan` | `local/public/` |
| オンライン版（画面）https://n-cho-1-tan-online.pages.dev | Pages プロジェクト `n-cho-1-tan-online` | `online/site/public/` と `online/site/functions/` |
| オンライン版（サーバー） | Worker `n1tan-online-core` | `online/core/` |

## 1. 緊急停止

問題に気づいたら、影響の小さい順に次の手段を使います。

### 1-1. オンライン対戦だけ止める（停止モード）

画面は表示したまま、対戦の受け付けを止めます。画面には「オンライン版をいま一時停止しています」と出て、1台で遊ぶ版へ案内します。

1. `online/core/wrangler.jsonc` の `"MAINTENANCE": "0"` を `"1"` にする。
2. 反映する。

   ```
   (cd online && npm run deploy:core)
   ```

戻すときは `"0"` にして、もう一度 `(cd online && npm run deploy:core)` を実行します。仕組みは `docs/PROTOCOL.md` の「緊急停止」にあります。

- `deploy:core` はディスク上の `wrangler.jsonc` を上げます（コミットしていなくても反映されます）。
- 停止モードのまま画面を出し直しても（`deploy:site`）、配布 zip の中の `MAINTENANCE` は常に `"0"` です（`online/scripts/pack.sh` が書き換え、できなければ止まる）。自分でホストする人が停止モードのまま立ててしまうことはありません。
- 停止モードは `/api/health` も 503 `maintenance` にするので、画面からも `curl https://n-cho-1-tan-online.pages.dev/api/health` でも確かめられます。

### 1-2. サイトごと止める（公開の停止）

権利者からの申し出があったときなど、画面ごと見せないようにします。中身が「公開を停止しました」だけのページを、同じ Pages プロジェクトに出します。

```
mkdir -p /tmp/n1tan-stop && printf '<!DOCTYPE html><meta charset="utf-8"><title>公開を停止しました</title><p>このサイトの公開を停止しました。</p>\n' > /tmp/n1tan-stop/index.html
(cd online && npx wrangler pages deploy /tmp/n1tan-stop --project-name n-cho-1-tan-online --branch main)
(cd online && npx wrangler pages deploy /tmp/n1tan-stop --project-name n-cho-1-tan --branch main)
```

あわせて 1-1 の停止モードにしておくと、サーバーも受け付けをやめます。
再開するときは「4. 公開の手順」で出し直します。

## 2. ロールバック（ひとつ前の版に戻す）

- **画面（Pages）**：Cloudflare のダッシュボードの「Workers & Pages」→ プロジェクト →「デプロイ」で、前の版の「ロールバック」を押す。
- **サーバー（Worker）**：次を実行する。

  ```
  (cd online/core && npx wrangler deployments list)
  (cd online/core && npx wrangler rollback)
  ```

  - **`wrangler rollback` は、コードと一緒に設定（`vars`）も前の版に戻します。** 停止モードの切り替え（1-1）も1つの版として数えるので、停止モードにした直後にロールバックすると `MAINTENANCE` も `"0"` に戻り、停止が解けます。
    停止したまま古いコードに戻したいときは、ロールバックした後に `deployments list` で `MAINTENANCE` を確かめ、必要なら 1-1 をもう一度行います（または、戻したいコードをリポジトリで取り出し、`"MAINTENANCE": "1"` のまま `deploy:core` する）。
  - Durable Objects のクラス名・binding・migrations を変えた版は、ロールバックで戻さないでください（保存しているデータと合わなくなります）。

## 3. 申し出・お問い合わせへの対応

- **受付箱を読む**：`sh online/scripts/admin.sh inbox`。消すときは `sh online/scripts/admin.sh delete '<key>'`。合言葉は `~/.config/n1tan-online/admin_token` から読みます。画面や記録に合言葉を出さないでください。運営者用の入口は IP ごとに1分10回まで（超えたら 429）です。
- **原案者・権利者からの申し出**：内容を確かめたら、その日のうちに「1-2. サイトごと止める」を実行してから返事をします。止めるかどうか迷ったら、止める方を選びます。
- **不具合の報告**：再現できたら、直して「4. 公開の手順」で出します。対戦が止まるなど影響が大きい場合は、先に「1-1」で止めます。
- 受付箱は500件で締め切ります（それ以上は 503 で断る）。対応が済んだものは消してください。

## 4. 公開の手順

1. 試験を通す。

   ```
   (cd online && npm test)
   (cd online && npm run test:integration)
   (cd online && npm run e2e)
   node scripts/check-public-dirs.mjs
   node scripts/sync-shared.mjs --check
   ```

   結合試験は `127.0.0.1:8791`、通し試験は `127.0.0.1:8790`・`8798` を使います。ほかの試験と同時に回すときは、`IT_PORT`（結合試験）・`E2E_ONLINE_PORT`・`E2E_LOCAL_PORT`（通し試験）でポートを変えます（例 `(cd online && IT_PORT=8891 npm run test:integration)`）。

2. **変更をコミットする。** 配布 zip は作業ツリーではなくコミット済みの中身（`git archive HEAD`）から作るので、コミットしないと zip に入りません（画面はディスク上のファイルを上げるので、画面と zip がずれます）。

3. サーバー → 画面 → 1台で遊ぶ版の順に出す。`deploy:site` は先に `npm run pack`（配布 zip の作り直し）を実行します。

   ```
   (cd online && npm run deploy:core)
   (cd online && npm run deploy:site)
   (cd online && npx wrangler pages deploy ../local/public --project-name n-cho-1-tan --branch main)
   ```

4. 公開中のファイルがリポジトリと同じことを確かめる（いま取り出している commit と比べます）。

   ```
   sh scripts/verify-deploy.sh
   ```

5. GitHub に push する（CI が試験を回します）。

Cloudflare に上げるのは `local/public/`・`online/site/public/`・`online/site/functions/`・`online/core/` だけです。リポジトリのルートや `docs/`・`.github/` などは上げません。
上げるフォルダに文書・`.env`・`package.json` などが入っていないことは、手順 1 の `check-public-dirs.mjs` が確かめます（ディスク上の中身も見ます）。

### ステージング（本番の前に、公開した形で確かめる）

本番とは別の core と画面に出して、本番と同じ Cloudflare の上で確かめるための場所です。部屋・受付箱・回数の制限の数え方は本番と分かれています。

| 出すもの | 設定 | 公開コマンド |
|---|---|---|
| core | `online/core/wrangler.jsonc` の `env.staging`（Worker 名 `n1tan-online-core-staging`。Durable Objects は本番と別。回数の制限の `namespace_id` は 1611〜1615） | `cd online/core && npx wrangler deploy --env staging` |
| 画面 | `online/site/wrangler.toml` の `[env.preview]`（`CORE` → `n1tan-online-core-staging`）。`main` 以外のブランチはプレビューとして扱われ、この設定を使う | `cd online && sh scripts/pack.sh && cd site && npx wrangler pages deploy --branch staging` |

- URL：https://staging.n-cho-1-tan-online.pages.dev
- core を先に出してから画面を出します（画面だけ先に出すと、`/api/*` が古い core か、まだ無い core を呼びます）。
- 本番の設定（`wrangler.jsonc` のトップレベル・`wrangler.toml` のトップレベルの `[[services]]`）はステージングのために変えません。
  `env` を足したので、本番の `npm run deploy:core`（`wrangler deploy`）は「環境を指定していない」と警告を出しますが、そのままトップレベル（本番）に出ます。
- ステージングの画面は公式のホスト名の下（`*.n-cho-1-tan-online.pages.dev`）なので、画面は公式サーバーと同じ扱いになります（`js/config.js` の `IS_OFFICIAL`。「有志のサーバー」の注意書きは出ません）。

## 5. 費用と無料枠

- Cloudflare は **Workers の無料プラン**で使います。無料プランのままなら、上限を超えても請求は来ません。その日はオンライン対戦が使えなくなり、日本時間の午前9時（UTC 0時）に戻ります。
- 有料プラン（Workers Paid）に切り替えると、上限を超えた分が請求されます。切り替えないでください。
- 使った量は、ダッシュボードの「Workers & Pages」→ `n1tan-online-core` の「指標」で見られます。
- 無料枠を守るためにコードでしていること（数値は `online/core/src/limits.js`）：
  - **IP ごとの回数制限**（`online/core/wrangler.jsonc` の `ratelimits`）：部屋の作成 `RL_CREATE` 1分10回・ランダムマッチ `RL_MATCH` 1分30回・部屋への接続と部屋の問い合わせ `RL_JOIN` 1分120回・運営者用 `RL_ADMIN` 1分10回・稼働確認 `RL_HEALTH` 1分120回。超えたら 429 `rate`。Cloudflare の拠点ごとのおおよその数え方で、多くの IP アドレスから来れば無料枠は守り切れません（`SECURITY.md` の「4. 既知の制限」）。
  - **部屋ごとの保存の上限**：1部屋の状態の保存は1分60回まで。超えた分は1分の終わりにまとめて保存します（状態は失わない）。
  - **メッセージの回数**：1人1秒10通・1分120通まで（超えたら 4008 で切る）。`ping` は Durable Object を起こさずに返します。
  - **`/api/health` は Durable Object を呼びません。** そのため、**Durable Objects の無料枠が尽きても `/api/health` は ok を返します。** Durable Objects の無料枠切れは、部屋を作る・つなぐときの 503 `capacity`（画面では「混み合っています」）と、ダッシュボードの指標で分かります。
- Rate Limiting の `namespace_id` は、このアカウントの中で重ならない番号にしてあります（1601〜1605）。同じアカウントに別の Worker を置くときは、別の番号にしてください（同じ番号どうしは回数を分け合います）。
