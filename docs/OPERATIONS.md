# 運営の手順（緊急停止・ロールバック・申し出への対応）

公開中の2つのサイトを運営するための手順です。コマンドはすべてリポジトリのルートから書いています。
Cloudflare へのログイン（`npx wrangler login`）が済んでいる前提です。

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
   cd online && npm run deploy:core
   ```

戻すときは `"0"` にして、もう一度 `npm run deploy:core` を実行します。仕組みは `docs/PROTOCOL.md` の「緊急停止」にあります。

### 1-2. サイトごと止める（公開の停止）

権利者からの申し出があったときなど、画面ごと見せないようにします。中身が「公開を停止しました」だけのページを、同じ Pages プロジェクトに出します。

```
mkdir -p /tmp/n1tan-stop && printf '<!DOCTYPE html><meta charset="utf-8"><title>公開を停止しました</title><p>このサイトの公開を停止しました。</p>\n' > /tmp/n1tan-stop/index.html
npx wrangler pages deploy /tmp/n1tan-stop --project-name n-cho-1-tan-online --branch main
npx wrangler pages deploy /tmp/n1tan-stop --project-name n-cho-1-tan --branch main
```

あわせて 1-1 の停止モードにしておくと、サーバーも受け付けをやめます。
再開するときは「4. 公開の手順」で出し直します。

## 2. ロールバック（ひとつ前の版に戻す）

- **画面（Pages）**：Cloudflare のダッシュボードの「Workers & Pages」→ プロジェクト →「デプロイ」で、前の版の「ロールバック」を押す。
- **サーバー（Worker）**：次を実行する。

  ```
  cd online/core && npx wrangler deployments list
  cd online/core && npx wrangler rollback
  ```

  Durable Objects のクラス名・binding・migrations を変えた版は、ロールバックで戻さないでください（保存しているデータと合わなくなります）。

## 3. 申し出・お問い合わせへの対応

- **受付箱を読む**：`sh online/scripts/admin.sh inbox`。消すときは `sh online/scripts/admin.sh delete '<key>'`。合言葉は `~/.config/n1tan-online/admin_token` から読みます。画面や記録に合言葉を出さないでください。
- **原案者・権利者からの申し出**：内容を確かめたら、その日のうちに「1-2. サイトごと止める」を実行してから返事をします。止めるかどうか迷ったら、止める方を選びます。
- **不具合の報告**：再現できたら、直して「4. 公開の手順」で出します。対戦が止まるなど影響が大きい場合は、先に「1-1」で止めます。

## 4. 公開の手順

1. 試験を通す。

   ```
   cd online && npm test && npm run test:integration && npm run e2e
   ```

2. サーバー → 画面 → 1台で遊ぶ版の順に出す。画面を出す前に、配布用の zip を作り直す。

   ```
   cd online && npm run deploy:core
   cd online && npm run pack && npm run deploy:site
   npx wrangler pages deploy local/public --project-name n-cho-1-tan --branch main
   ```

3. 公開中のファイルがリポジトリと同じことを確かめる。

   ```
   sh scripts/verify-deploy.sh
   ```

4. GitHub に push する（CI が試験を回します）。

Cloudflare に上げるのは `local/public/`・`online/site/public/`・`online/site/functions/`・`online/core/` だけです。リポジトリのルートや `docs/`・`.github/` などは上げません。

## 5. 費用

- Cloudflare は **Workers の無料プラン**で使います。無料プランのままなら、上限を超えても請求は来ません。その日はオンライン対戦が使えなくなり、日本時間の午前9時（UTC 0時）に戻ります。
- 有料プラン（Workers Paid）に切り替えると、上限を超えた分が請求されます。切り替えないでください。
- 使った量は、ダッシュボードの「Workers & Pages」→ `n1tan-online-core` の「指標」で見られます。
