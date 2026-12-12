# セキュリティに関わる事実のまとめ

このリポジトリのコードを読んで分かる事実だけを書いています。各項目の後ろの `（ ）` が、確かめたファイルです。
「書いていないこと」は、コードから確かめられなかったか、Cloudflare 側の仕様に任せている部分です。

- 1台で遊ぶ版：`local/public/`
- オンライン版：画面は `online/site/public/`、サーバーは `online/core/src/`

---

## 1. 1台で遊ぶ版

ファイルの場所は、特に書かない限り `local/public/` からの相対です。カードのデータ・共有デッキのコード・入力の掃除の正本は `shared/` にあり、`js/shared/` はその写しです（`node scripts/sync-shared.mjs --check` で同じことを確かめられます）。

### 通信

- ページ（HTML・CSS・JS）を読み込んだ後は、サーバーと通信しません。`fetch`・`XMLHttpRequest`・`WebSocket`・`sendBeacon` は使っていません（`js/` 全体）。CSP の `connect-src 'none'` でも止めています。
- 外部のスクリプト・スタイル・フォントは読み込みません。読み込むのは同じ場所の `style.css` と `js/` の ES modules だけです（`index.html`・`_headers`）。
- 存在しないパスには `404.html`（トップへのリンクだけ。スクリプトは無く、`/style.css` だけを読む）を 404 で返します。これが無いと Cloudflare Pages は `index.html` を 200 で返し、`/foo/bar` のようなパスで相対パスの JS・CSS が読めない画面になります。
- 外部へのリンクはありますが、押したときにだけ開きます：どんじゃす #16 の動画、オンライン版、オンライン版の免責事項・お問い合わせ、X（旧 Twitter）の投稿画面と検索（`js/views/title.js`・`js/views/multi.js`・`js/solo.js`・`index.html`）。X の投稿画面には、結果の文（ポジション・短所・出した長所・コメント）を URL に入れて渡します（`js/rules.js` の `soloShareText()`・`multiShareText()`、`js/solo.js` の `openSoloXPost()`）。新しいタブは `noopener` で開き、`Referrer-Policy: no-referrer` なのでリンク先へこのページの URL は送りません。

### 保存するデータ

- localStorage を読み書きするのは `js/storage.js` だけで、キーは次の2つです。
  - `n1tan.deck.v1`：デッキ編集の内容（追加したカードの文と、外した初期カードの文）の JSON
  - `n1tan.sound.v1`：音の ON/OFF（`"on"` か `"off"`）
- 読むときは、JSON として読めないものは「読み込めなかった」として初期のデッキで遊び（保存し直すまで中身は消しません）、読めたものも `shared/deckcode.js` の `normalizeDeckEdit()` で決まりどおりの形に直します（文字列と数だけを取り出し、`cleanText()` で掃除して1枚40文字まで・追加は200枚まで・重複を除く・初期カードと同じ文は「外さない」扱い）。
- Cookie・sessionStorage・IndexedDB は使っていません。

### デッキの共有

- 共有 URL は `https://n-cho-1-tan.pages.dev/#deck=<コード>` の形で、デッキの中身は URL の `#` の後ろに入ります。`#` の後ろはブラウザからサーバーへ送られません（`js/deck.js` の `shareDeck()`）。
- コードは `{v:1, f:{a:[追加した短所], r:[外した短所の番号]}, s:{…長所…}}` の JSON を deflate-raw で圧縮して base64url にしたもの（先頭 `z`。圧縮できない環境では無圧縮の `j`）です（`shared/deckcode.js`）。
- 読むときは、コードは16000文字まで・展開後64KB まで（展開しながら数え、超えたら止める）・追加カードは200枚まで・1枚は掃除の前に長さを切ってから `cleanText()` を通して40文字まで、外す番号は整数で範囲内のものだけ、版 `v` が1でなければ読みません（`shared/deckcode.js` の `decodeDeckEdit()`、上限は `shared/limits.js`）。
- 共有 URL を開くと、URL から `#deck=…` を消したうえで、読み込むかどうかを確認ダイアログで聞き、了承したときだけ置き換えます。ダイアログには、読み込んだ後の枚数と、追加カードの文（`esc()` を通したもの）を出します（`js/deck.js` の `loadSharedDeckFromHash()`）。
- 作る側も、読み込む側の上限に収まらないコードは作らず「あと◯枚減らすと共有できます」と出します（`shared/deckcode.js` の `fitDeckCode()`）。

### 入力の掃除

- 名前（12文字）・JOKER の文（40文字）・ソロのコメント（80文字・改行可）・追加カード（40文字）は、`shared/text.js` の `cleanText()`（コメントは改行を残す `cleanMultiline()`）を通します。NFKC で正規化 → 制御文字・見えない文字（ゼロ幅文字・方向制御文字など）を削除 → URL らしい部分を削除 → 空白をまとめる → 決まった言葉の一覧を同じ長さの「＊」に置き換え → 文字数で切る、の順です。とても長い入力は、最初に上限の8倍で切ってから掃除します。
- HTML の記号は消さず、画面に出すときの `esc()` で無害にします。

### 画面への表示

- 画面の HTML は `js/views/` の関数が文字列で組み立て、`js/render.js`（本文・上の帯・下の帯・デッキ編集）と `js/ui.js`（確認ダイアログの本文）で `innerHTML` に入れます。人が入れた文・カードの文はすべて `esc()`（`&` `<` `>` `"` `'` を実体参照にする。`shared/text.js`）を通し、数は `Number()` を通してから入れます。
- HTML にインラインの処理（`onclick` など）・`<script>`・`style` 属性はありません。押されたボタンは `data-action`（決まった名前）と `data-index`・`data-value`（数字か決まった文字列）で区別し、`js/main.js` が `document` で受けて対応表の関数を呼びます。対応表に無い名前は何もしません。
- 見た目を JS から変えるのは、開票の棒の幅（`element.style.width`）と、上の帯・下の帯の高さの CSS 変数だけです。CSSOM 経由なので CSP の `style-src 'self'` に当たりません。
- ソロの結果の画像は canvas に描いて `data:` URL にします（`js/share-image.js`）。

### 応答ヘッダ（`_headers`）

```
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()
X-Frame-Options: DENY
X-Robots-Tag: noindex, nofollow
```

- `blob:` は今は使っていません。
- 手元の `node scripts/serve-static.mjs local/public` も同じ `_headers` を読んで同じヘッダを付けます。このヘッダのもとで Chromium と WebKit でソロ・対戦・デッキ編集・共有を最後まで遊び、CSP の違反（`securitypolicyviolation`）が0件であることを確かめました。

---

## 2. オンライン版：ブラウザ側

### 通信先

- 画面のプログラムが通信するのは、画面を配っているのと同じサーバーの次の4つだけです（`online/site/public/js/net.js`）。
  - `GET /api/health`（つながるかの確認）
  - `POST /api/rooms`（部屋を作る。本文なし）
  - `WebSocket /api/rooms/<部屋コード>/ws?token=<合言葉>&name=<名前>`（部屋）
  - `WebSocket /api/match?name=<名前>`（ランダムマッチ）
- 免責事項のページのお問い合わせフォームは `POST /api/contact` に `{kind, message, reply}` を送ります（`online/site/public/doc.js`）。
- 外部のスクリプト・スタイル・フォントは読み込みません（`online/site/public/index.html`・`terms.html`・`selfhost.html`）。
- 外部へのリンク（押したときにだけ開く）：どんじゃす #16 の動画、1台で遊ぶ版、X の投稿画面（結果の文を URL に入れる）、公式サーバーだけに出るお知らせ（PR）の YouTube チャンネル、Cloudflare・Node.js のサイト（`js/views/*.js`・`js/banner.js`・`*.html`）。

### 保存するデータ（ブラウザ）

localStorage を読み書きするのは `online/site/public/js/storage.js` だけで、キーは次の3種類です。Cookie・sessionStorage・IndexedDB は使っていません。

| キー | 中身 |
|---|---|
| `n1on.name` | 自分で入れた名前 |
| `n1on.tok.<部屋コード>` | その部屋に入り直すための合言葉（サーバーが `crypto.randomUUID()` で作ったもの）。部屋ごとに1つ増え、自動では消さない |
| `n1on.banner.closedAt` | 画面下のお知らせの × を押した時刻（ミリ秒）。3時間は出さない（`js/banner.js`） |

### 画面への表示

- サーバーから届いた名前・カードの文などは `esc()` を通してから HTML に入れています（`js/util.js`、`js/views/*.js`）。
- `onclick` に入る値は、数字の番号・決まった文字列・サーバーが作った参加者 ID（`p`/`c` と英数字8文字。`core/src/game.js` の `randomId()`）だけです（`js/views/room.js`・`js/views/game.js`・`js/views/parts.js`）。
- 画面の HTML から呼ぶ関数は `js/main.js` で `window` に出しているものだけです。

---

## 3. オンライン版：サーバー側

### 構成

- ブラウザの `/api/*` は Pages Functions が中身を変えずに core の Worker へ渡します（`online/site/functions/api/[[path]].js` の1行）。
- core の Worker は公開 URL を持ちません（`online/core/wrangler.jsonc` の `workers_dev: false`・`preview_urls: false`）。
- Worker の振り分けは `online/core/src/index.js` の1か所です。`/api/` で始まらないもの・知らない道は 404 を返します。

### エンドポイントと確認の順番（`online/core/src/index.js`）

| 道 | 誰が使えるか・何を確かめるか |
|---|---|
| `GET /api/health` | どこからでも（`Access-Control-Allow-Origin: *`）。下の Origin の確認より前に返す。返すのは `ok`・`app`・`version` だけ |
| ここから下はすべて `originOk()` を通る | `Origin` ヘッダが無いか、`Origin` のホストがこのサーバーと同じか、`localhost`・`127.0.0.1` のときだけ通し、ほかは 403 |
| `POST /api/contact` | お問い合わせ。POST 以外は 405。中身の確認は `board.js` |
| `GET /api/admin/inbox`・`POST /api/admin/delete` | `Authorization: Bearer <ADMIN_TOKEN>` が一致しないと 403。`ADMIN_TOKEN` が設定されていなければ常に 403 |
| `GET /api/match`（WebSocket） | ランダムマッチ（`matchmaker.js`） |
| `POST /api/rooms` | 部屋を作る。部屋コードはサーバーが決める（`codes.js`） |
| `GET /api/rooms/<コード>`・`/ws` | コードの形（英大文字と数字の5文字）を確かめ、違えば 400（`codes.js` の `isRoomCode()`） |

Durable Objects の無料枠を超えて呼び出しが失敗したときは 503 `{"ok":false,"error":"capacity"}` を返します。

### サーバーに保存するデータと保存期間

| どこ | 何を | いつまで |
|---|---|---|
| GameRoom（部屋ごと） | 部屋の状態 1件（キー `st`）：部屋コード・設定・参加者（名前・合言葉・手札・自作カード・提出したカード・投票・得点）・お題・履歴・読み込んだ共有デッキ | 誰もつながっていない状態で、最後の操作から20分たつと `deleteAll()` で消す（`room.js` の `alarm()`、`limits.js` の `IDLE_CLOSE_MS`） |
| Matchmaker（全体で1つ） | ストレージには次の起床時刻（alarm）だけ。待っている人の名前と待ち始めた時刻は WebSocket に付けた attachment に持つ | 部屋に送り出すか、切断したら使わなくなる（`matchmaker.js`） |
| Board（全体で1つ） | お問い合わせ：種類・本文（2000文字まで）・返信先（200文字まで。任意）・受け付けた時刻 | 運営者が `/api/admin/delete` で消すまで。最大500件（`board.js`、`limits.js`） |

- IP アドレスはストレージに保存しません。お問い合わせの回数制限のために、Board のメモリ上で `CF-Connecting-IP` ごとに直近1時間の受付時刻を持つだけです（`board.js` の `limited()`）。
- `online/core/wrangler.jsonc` で `observability`（Workers Logs）を有効にしています。Cloudflare のダッシュボードに要求の記録が残ります（記録される項目と保存期間は Cloudflare の仕様によります）。WebSocket の URL には名前と合言葉が入る点に注意してください（上の「通信先」）。

### 入力の検証と上限

上限の数値は `online/core/src/limits.js` にまとめています。

- **名前**：`cleanText()` で掃除して12文字まで。空なら「プレイヤーN」（ランダムマッチでは「プレイヤー」）。同じ名前には番号を付ける（`game.js` の `addPlayer()`、`matchmaker.js`）。
- **自作カード**：3枚まで・1枚30文字まで。種類は `flaw` 以外はすべて `strength` として扱う。空になったものは捨てる（`game.js` の `submitCustom()`）。
- **JOKER の文**：30文字まで（`game.js` の `submitSelection()`）。
- **`cleanText()`**（`game.js`）：NFKC で正規化 → 制御文字・見えない文字（ゼロ幅文字・方向制御文字など）を削除 → URL らしい部分を削除 → 空白をまとめる → 決まった言葉の一覧を同じ長さの「＊」に置き換え → 文字数で切る。HTML の記号は消さず、画面の `esc()` で無害にします。
- **WebSocket のメッセージ**（`room.js` の `webSocketMessage()`）：
  - 文字列で 20000 文字を超えるもの・JSON として読めないものは無視
  - そのつながりに紐づく参加者がいなければ切断
  - 受け付ける `type` は `rename` / `settings` / `deck` / `addCpu` / `kick` / `start` / `custom` / `select` / `vote` / `ready` / `leave` だけ（ほかは無視。`ping` は Durable Object を起こさずに `pong` を返す）
  - ホストだけの操作（`settings` / `deck` / `addCpu` / `kick` / `start`）は `hostId` と一致するかで確かめる
  - 設定は決まった値だけ受け付ける：ルールは `normal` / `blackjack`、JOKER は真偽値、時間は 60 / 90 / 120 秒
  - 出すカードの番号は整数で手札の範囲内のものだけ、矛盾するカードは拒否、投票先は部屋にいる参加者だけ、1回戦に1回だけ（`game.js` の `submitSelection()`・`castVote()`）
- **部屋への参加**（`room.js` の `/ws`）：合言葉が一致すれば同じ人として戻れる。合言葉が無い・違う場合は、部屋を立てる方式でロビーにいて、4人未満のときだけ新しい参加者として入れる。同じ人の古い接続は閉じる。
- **共有デッキのコード**（`deckcode.js`。中身は1台版と同じ `shared/deckcode.js`）：長さ16000文字まで・展開後64KB まで（展開しながら数えて超えたら止める）・追加カードは200枚まで・1枚は長さを切ってから `cleanText()` を通して40文字まで。外す番号は整数で範囲内のものだけ。版 `v` が1でなければ読まない。
- **お問い合わせ**（`board.js`）：本文は NFKC・制御文字の削除・2000文字まで、空なら 400。返信先は NFKC・200文字まで。種類は決まった3つ以外は「その他」。

### 回数制限

- お問い合わせ：同じ IP アドレスから1時間に5件まで。超えると 429（`board.js` の `limited()`）。数え方はメモリ上だけなので、Durable Object が止まると数え直しになります。
- 受付箱全体：500件を超えて預からない（503）。
- **部屋の作成・部屋の WebSocket のメッセージ・ランダムマッチの接続・`/api/rooms/<コード>` の問い合わせ・管理用の入口には、回数制限はありません。** 上限は Cloudflare の無料枠（超えると 503）だけです。

### 他の人に見せるもの（`game.js` の `viewFor()`）

ゲームの状態はすべてサーバーが持ち、各参加者には次のものだけを送ります。

- 自分の手札は自分にだけ。他人の手札は枚数だけ。
- 他人の出したカードは投票の段階から。それまでは「出したかどうか」だけ。
- 伏せた2枚目の短所（N長2短）は、めくられるまで中身を送らない。
- 誰が誰に投票したかは開票の後から。
- 合言葉（token）は、本人がつないだときの `joined` メッセージ（`room.js`）とランダムマッチの `matched` メッセージ（`matchmaker.js`）で本人にだけ送り、`viewFor()` には入れない。

### 管理用の受付箱と合言葉

- 合言葉 `ADMIN_TOKEN` は Cloudflare の secret（`wrangler secret put ADMIN_TOKEN`）で Worker に渡します。リポジトリには入っていません。手元で動かすときは `online/core/.dev.vars` に書き、このファイルは `.gitignore` で除外しています（`.gitignore`・`online/.gitignore`）。
- 確認は `Authorization` ヘッダが `"Bearer " + ADMIN_TOKEN` と完全に一致するかの比較です（`index.js`）。
- 運営者用の `online/scripts/admin.sh` は、合言葉をリポジトリの外のファイル（既定は `~/.config/n1tan-online/admin_token`）から読みます。配布用の zip には `admin.sh` と `.dev.vars` を入れません（`online/scripts/pack.sh`）。

### CORS と応答ヘッダ

- CORS のヘッダを付けるのは `/api/health` の `Access-Control-Allow-Origin: *` だけです（`index.js`）。ほかの `/api/*` には付けないので、別のサイトのページからブラウザで中身を読むことはできません。
- 画面のファイルには `X-Robots-Tag: noindex, nofollow`・`X-Content-Type-Options: nosniff`・`Referrer-Policy: strict-origin-when-cross-origin`・`X-Frame-Options: DENY` を付けています（`online/site/public/_headers`）。手元の `npm run dev` でも `/` にこれらが付くことを確かめました。Content-Security-Policy は付けていません。

---

## 4. 既知の制限・弱いところ

直していない点を、そのまま書きます。

1. **Origin の確認は「ブラウザから別のサイト経由で使われないように」するためのものです。** `Origin` ヘッダの無い要求は通すので、ブラウザ以外のプログラムからは部屋の作成・参加・お問い合わせの送信ができます（`index.js` の `originOk()`）。
2. **回数制限があるのはお問い合わせだけです。** 部屋の作成・メッセージの送信・ランダムマッチ・部屋コードの問い合わせを大量に送られると、無料枠を使い切って、その日はほかの人が遊べなくなる可能性があります。お問い合わせの回数制限もメモリ上だけです。
3. **部屋コードは5文字（31種類の文字）です。** ロビーにいる部屋は、コードが分かれば誰でも入れます（招待 URL・部屋コードを知っている人が入る、という作りのため）。`/api/rooms/<コード>` で部屋の有無と人数を問い合わせられ、回数制限はありません。
4. **合言葉と名前が WebSocket の URL に入ります。** Workers Logs やブラウザの開発者ツールに URL が残る場合があります。
5. **管理用の合言葉の比較は、ふつうの文字列の比較です**（一定時間で比べる方法ではありません）。管理用の入口に回数制限はありません。
6. **Content-Security-Policy を付けていません。** 画面の HTML が `onclick` などのインラインの処理とインラインの `style` を使っているためです。人が入れた文は `esc()` を通しているので、いまの書き方ではスクリプトとして動かない作りですが、CSP による二重の守りはありません。
7. **言葉の伏せ字は決まった一覧との一致だけです**（`game.js` の `NG_WORDS`）。言い換え・当て字は防げません。
8. **オンライン版のブラウザに残る合言葉（`n1on.tok.<部屋コード>`）は自動では消えません。** 部屋そのものはサーバーで消えるので、古い合言葉は使い道がありません。
9. お問い合わせの返信先（メールアドレスなど）は、書いた場合は運営者が消すまでサーバーに残ります。

---

## 5. 確かめ方

- 単体テスト：`cd online && npm install && npm test`（`online/test/`。`cleanText()`・`viewFor()` が他人の手札や合言葉を渡さないこと・共有デッキの上限・部屋コードの形・`esc()` などを確かめます）
- 手元で動かす：`cd online && npm run dev` で http://localhost:8787 。1台で遊ぶ版は `node scripts/serve-static.mjs local/public 8000` で http://127.0.0.1:8000 （本番と同じ CSP などのヘッダを付けて配ります）。
