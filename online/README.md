# N長1短 online（非公式ファンメイド版）

YouTube『どんじゃす』の #16「たむらさんが作ってきたカードゲームが面白すぎる」で、たむらかえさんが発案したカードゲーム『N長1短ゲーム』を、それぞれの端末からオンラインで遊べるようにしたファンメイド版です。
どんじゃすのお二人・番組とは関係がありません。原案のクレジットは消さずに使ってください。

- 公開版：https://n-cho-1-tan-online.pages.dev/
- 1台で遊ぶ版：https://n-cho-1-tan.pages.dev/

## 必要なもの

- Node.js 22.19 以上（https://nodejs.org/ja 。使っている wrangler 4.173.1 の要件です）
- （B の場合のみ）Cloudflare の無料アカウント

最初に、展開したフォルダで1回だけ実行します。`package-lock.json` のとおりの版（wrangler 4.173.1）が入ります。

```
npm ci
```

（`npm install` でも同じ版が入ります。）

## A. 家の PC で立てる（同じ Wi-Fi の人と遊ぶ・アカウント不要）

```
npm run dev
```

1. 立てた PC のブラウザで http://localhost:8787 を開きます。
2. ほかの人は同じ Wi-Fi のスマホ・PC から `http://（立てた PC の IP アドレス）:8787` を開きます。
   - IP アドレスは Mac なら「システム設定 → Wi-Fi → 詳細」、Windows ならコマンドプロンプトで `ipconfig` の「IPv4 アドレス」で確かめられます。
3. 終わったら、ターミナルで Ctrl + C を押すと止まります。

うまくつながらないときは、PC のファイアウォールで 8787 番ポートが許可されているか確かめてください。
この方法は手元の確認用の設定（`core/wrangler.dev.jsonc`）で動き、同じ Wi-Fi の誰からでも入れます。家の外に公開する用途には使わないでください。

## B. 自分の Cloudflare に置く（どこからでも遊べる・無料枠は自分の分）

```
npx wrangler login
npm run deploy:core
npx wrangler pages project create （好きな名前） --production-branch main
```

`site/wrangler.toml` の `name` を、いま決めた名前に書き換えてから:

```
npm run deploy:site
```

表示された `https://（名前）.pages.dev/` が自分の公開先です。

- `deploy:core` は、サーバー（Worker と Durable Objects）と、IP アドレスごとの回数制限（`core/wrangler.jsonc` の `ratelimits` の `RL_CREATE`・`RL_MATCH`・`RL_JOIN`・`RL_ADMIN`・`RL_HEALTH`）を置きます。回数制限は消さないでください（消すと、無料枠を守る仕組みが弱くなります）。
- 同じアカウントで2つ以上立てるときは、`core/wrangler.jsonc` の `name` と、`site/wrangler.toml` の `service` を同じ新しい名前にそろえてください。`ratelimits` の `namespace_id` も、ほかと重ならない番号に変えてください（同じ番号どうしは回数を分け合います）。
- `core/wrangler.jsonc` の `MAINTENANCE` が `"1"` だと停止モード（オンライン対戦を受け付けない）になります。ふだんは `"0"` のままにします。
- お問い合わせの受付箱を読むための合言葉は、使う場合だけ `core` フォルダで `npx wrangler secret put ADMIN_TOKEN` で設定します。設定しなければ運営者用の入口は使えません（常に 403）。
- 無料プランのままなら、上限を超えても請求は来ません（その日は遊べなくなり、日本時間の午前9時に戻ります）。
- 画面は検索に出ない設定（noindex）になっています。画面下のお知らせ（PR）は公式サーバーだけに出るもので、自分で立てたサーバーには出ません。

## 使うときのお願い

- 非公式のファンメイド版です。原案のクレジット（たむらかえさん・どんじゃす #16）を消さないでください。
- 販売・広告などで収益を得る使い方はしないでください。
- 権利者の方からお申し出があった場合は、公開を止めてください。
- 配布しているコードは無保証です。立てたサーバーの運営・データの扱い・費用は、立てた人の責任になります。
