# N長1短 online（非公式ファンメイド版）

YouTube『どんじゃす』の #16「たむらさんが作ってきたカードゲームが面白すぎる」で、たむらかえさんが発案したカードゲーム『N長1短ゲーム』を、それぞれの端末からオンラインで遊べるようにしたファンメイド版です。
どんじゃすのお二人・番組とは関係がありません。原案のクレジットは消さずに使ってください。

- 公開版：https://n-cho-1-tan-online.pages.dev/
- 1台で遊ぶ版：https://n-cho-1-tan.pages.dev/

## 必要なもの

- Node.js 20 以上（https://nodejs.org/ja ）
- （B の場合のみ）Cloudflare の無料アカウント

最初に、展開したフォルダで1回だけ実行します。

```
npm install
```

## A. 家の PC で立てる（同じ Wi-Fi の人と遊ぶ・アカウント不要）

```
npm run dev
```

1. 立てた PC のブラウザで http://localhost:8787 を開きます。
2. ほかの人は同じ Wi-Fi のスマホ・PC から `http://（立てた PC の IP アドレス）:8787` を開きます。
   - IP アドレスは Mac なら「システム設定 → Wi-Fi → 詳細」、Windows ならコマンドプロンプトで `ipconfig` の「IPv4 アドレス」で確かめられます。
3. 終わったら、ターミナルで Ctrl + C を押すと止まります。

うまくつながらないときは、PC のファイアウォールで 8787 番ポートが許可されているか確かめてください。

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

- 同じアカウントで2つ以上立てるときは、`core/wrangler.jsonc` の `name` と、`site/wrangler.toml` の `service` を同じ新しい名前にそろえてください。
- 無料プランのままなら、上限を超えても請求は来ません（その日は遊べなくなり、日本時間の午前9時に戻ります）。
- 画面は検索に出ない設定（noindex）になっています。

## 使うときのお願い

- 非公式のファンメイド版です。原案のクレジット（たむらかえさん・どんじゃす #16）を消さないでください。
- 販売・広告などで収益を得る使い方はしないでください。
- 権利者の方からお申し出があった場合は、公開を止めてください。
