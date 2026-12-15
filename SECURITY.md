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

- localStorage を読み書きするのは `js/storage.js` だけで、キーは次の4つです。
  - `n1tan.deck.v1`：デッキ編集の内容（追加したカードの文と、外した初期カードの文）の JSON
  - `n1tan.sound.v1`：音の ON/OFF（`"on"` か `"off"`）
  - `n1tan.guide.v1`：遊び方ガイドを見たか（`"seen"` だけ。読めないときは「見た」として扱い、自動では開かない）
  - `n1tan.hints.v1`：初回だけのヒントを見たか（`{"pick":true,"vote":true}` の形の JSON。決まった名前だけを読む）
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
```

- `blob:` は今は使っていません。
- 手元の `node scripts/serve-static.mjs local/public` も同じ `_headers` を読んで同じヘッダを付けます。このヘッダのもとで Chromium と WebKit でソロ・対戦・デッキ編集・共有を最後まで遊び、CSP の違反（`securitypolicyviolation`）が0件であることを確かめました。

---

## 2. オンライン版：ブラウザ側

ファイルの場所は、特に書かない限り `online/site/public/` からの相対です。

### 通信先

- 画面のプログラムが通信するのは、画面を配っているのと同じサーバーの次のものだけです（`js/api.js`・`js/net.js`・`js/session.js`）。
  - `GET /api/health`（つながるかの確認）
  - `POST /api/rooms`（部屋を作る。本文なし）
  - `GET /api/rooms/<部屋コード>`（一度も入れないまま切れたときに、部屋があるかを確かめる）
  - WebSocket `/api/rooms/<部屋コード>/ws`（部屋）
  - WebSocket `/api/match`（ランダムマッチ）
- **合言葉と名前は URL に載せません。** WebSocket がつながった後に、最初の1通 `{"type":"hello", token, name}` で送ります（`docs/PROTOCOL.md`）。URL に入るのは部屋コードだけです。
- 免責事項のページのお問い合わせフォームは `POST /api/contact` に `{kind, message, reply}` を送ります（`js/doc.js`）。
- 外部のスクリプト・スタイル・フォントは読み込みません（`index.html`・`terms.html`・`selfhost.html`・`404.html`）。
- 外部へのリンク（押したときにだけ開く。新しいタブで開くものは `rel="noopener noreferrer"`）：どんじゃす #16 の動画、1台で遊ぶ版、X の投稿画面（最終結果の文を URL に入れる。`js/views/game.js`）、公式サーバーだけに出るお知らせ（PR）の YouTube チャンネル（`js/banner.js`）、Node.js・Cloudflare のサイト（`selfhost.html`・`terms.html`）、有志のサーバーで見たときの公式サーバーの免責事項（`terms.html`）。

### 保存するデータ（ブラウザ）

localStorage を読み書きするのは `js/storage.js` だけで、キーは次の5種類です。Cookie・sessionStorage・IndexedDB は使っていません。読んだ値は形を確かめてから使います。

| キー | 中身 | いつ消すか |
|---|---|---|
| `n1on.name` | 自分で入れた名前（制御文字を除き、前後の空白を除いて12文字まで） | 自動では消さない |
| `n1on.tok.<部屋コード>` | その部屋に入り直すための合言葉。JSON `{t: サーバーが作った UUID, at: 保存した時刻}` | 起動時（`js/main.js` から `pruneStorage()`）に、12時間より古いもの・形の違うもの・部屋コードの形でないもの・新しい方から20件を超えたものを消す |
| `n1on.banner.closedAt` | 画面下のお知らせ（PR）の × を押した時刻（ミリ秒）。3時間は出さない（`js/banner.js`） | 未来の時刻・数でない値は起動時に消す |
| `n1on.guide.seen` | 遊び方ガイドを一度見た印（値は `"1"` だけ。`js/guide.js`。初めての人に自動で1回だけ出すため） | `"1"` でない値は起動時に消す |
| `n1on.hint.select` / `n1on.hint.vote` | 長所を選ぶ・投票の画面の初回だけのヒントを見た印（値は `"1"` だけ。`js/views/game.js`） | `"1"` でない値は起動時に消す |

- 以前の形（合言葉の文字列だけ）が残っていたら、起動時にその時刻を付けて `{t, at}` の形に直します（そこから12時間で消える）。
- 書きかけの自作カードや選んでいるカードはブラウザには置かず、サーバーの下書き（`draft`）として送ります（`js/draft.js`。1.2秒に1回まで）。

### 画面への表示

- 画面の HTML は `js/views/` の関数が文字列で組み立て、`js/render.js` が `innerHTML` に入れます。サーバーから届いた名前・カードの文などは `esc()`（`&` `<` `>` `"` `'` を実体参照にする。`js/util.js`）を通し、数は `Number()` を通してから入れます。`js/banner.js` も `innerHTML` を使いますが、中身は決まった文字列だけです。
- HTML にインラインの処理（`onclick` など）・`<script>` の中身・`style` 属性はありません。`window` に関数も出していません。押されたボタンは `data-action`（決まった名前）で区別し、`js/events.js` が `document` の1か所で受けて対応表の関数を呼びます。対応表に無い名前は何もしません。
- ボタンに付ける値は、数字の番号（`data-index`。整数 0〜99 のものだけ使う）・決まった文字列（`data-setting`・`data-value`・`data-kind`）・サーバーが作った参加者 ID（`data-pid`。`esc()` を通して入れる）です。送る前に `js/actions.js` が決まった形か確かめます（参加者 ID は `/^[pc][a-z0-9]{1,16}$/` で、いまの部屋にいる人だけ）。
- 見た目を JS から変えるのは、開票の棒の幅（`element.style.width`）と、下の帯・お知らせの高さの CSS 変数（`--sticky-h`・`--pr-h`）だけです。CSSOM 経由なので CSP の `style-src 'self'` に当たりません。
- `404.html` はトップへのリンクだけで、スクリプトはありません。

### 応答ヘッダ（`_headers`）

```
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
X-Frame-Options: DENY
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'
Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()
```

- `connect-src 'self'` で、通信（`fetch`・WebSocket）は同じ場所だけです。スクリプト・スタイルは同じ場所のファイルだけで、インラインのものは動きません。
- v0.2.1 から、公式の2つのサイトは検索に出します（`X-Robots-Tag: noindex` を外し、`robots.txt`・`sitemap.xml` を置きました。`404.html`・`terms.html`・`selfhost.html` は meta で検索に出しません）。自分でホストする人向けの配布 zip では、`online/scripts/pack.sh` が `_headers` に `X-Robots-Tag: noindex, nofollow` を足し、`robots.txt`・`sitemap.xml` を外すので、自分で立てたサーバーは検索に出ません。
- `_headers` は Cloudflare Pages が静的ファイルに付けるものです。`/api/*`（Pages Functions → core）の応答には付きません。
- 通し試験（`npm run e2e`）は、すべての試験でブラウザのコンソールのエラーを数えて失敗にします。部屋の鍵の試験（`online/e2e/online/lock.spec.js`）では、`securitypolicyviolation` が0件であることも確かめています。

---

## 3. オンライン版：サーバー側

ファイルの場所は、特に書かない限り `online/core/src/` からの相対です。通信の取り決めの全体は `docs/PROTOCOL.md` にあります。

### 構成

- ブラウザの `/api/*` は Pages Functions が中身を変えずに core の Worker へ渡します（`online/site/functions/api/[[path]].js` の1行。サービスバインディング `CORE`）。
- core の Worker は公開 URL を持ちません（`online/core/wrangler.jsonc` の `workers_dev: false`・`preview_urls: false`）。
- Worker の振り分けは `index.js` の1か所（道とメソッドの表 `ROUTES`）です。`/api/` で始まらないもの・知らない道は 404、決めたメソッド以外は 405 を返します。
- 部屋（`room.js`）は「配線」だけを受け持ち、メッセージの種類ごとの検証と処理は `handlers.js`、ゲームの進行は `phases.js`、各人に送るものは `view.js` にあります。`game.js` は名前を集めて出し直すだけです。

### エンドポイントと確かめる順番（`index.js`）

| 道 | 誰が使えるか・何を確かめるか |
|---|---|
| （すべて） | 停止モード（環境変数 `MAINTENANCE` が `"1"`。`maintenance.js`）なら 503 `maintenance` |
| `GET`・`HEAD /api/health` | どこからでも（`Access-Control-Allow-Origin: *`）。Origin の確認より前に返す。IP ごとの回数制限 `RL_HEALTH`。返すのは `ok`・`app`・`version` だけ。**Durable Object は呼ばない** |
| ここから下はすべて `originOk()` を通る | `Origin` ヘッダが無いか、`Origin` のホストがこのサーバーと同じときだけ通し、ほかは 403。`localhost`・`127.0.0.1` を通すのは、手元の確認用の設定（`wrangler.dev.jsonc`・`wrangler.test.jsonc`・`wrangler.e2e.jsonc`）の `DEV_ALLOW_LOCALHOST: "1"` のときだけ（本番の `wrangler.jsonc` には無い） |
| `POST /api/contact` | お問い合わせ。中身の確認と回数制限は `board.js`・`contact.js` |
| `GET /api/admin/inbox`・`POST /api/admin/delete` | 運営者用。先に IP ごとの回数制限 `RL_ADMIN`、次に合言葉（下の「運営者用の入口」） |
| `GET /api/match`（WebSocket） | ランダムマッチ（`matchmaker.js`）。IP ごとの回数制限 `RL_MATCH` |
| `POST /api/rooms` | 部屋を作る。部屋コードはサーバーが決める（`rooms.js`・`codes.js`）。IP ごとの回数制限 `RL_CREATE` |
| `GET /api/rooms/<コード>`・`/ws` | コードの形（下の「部屋コードと ID」）を確かめて違えば 400、IP ごとの回数制限 `RL_JOIN`、部屋が無ければ 404 |

**応答の種類**：IP ごとの回数制限を超えたら 429 `{ok:false, error:"rate"}`、メソッドが違えば 405、停止モードは 503 `{ok:false, error:"maintenance"}`、
Durable Objects の無料枠・容量を超えて呼び出しが失敗したときだけ 503 `{ok:false, error:"capacity"}`、それ以外の例外は 500 `{ok:false, error:"internal"}`（`errors.js`。`RangeError`・`TypeError`・`ReferenceError`・`SyntaxError` は文面によらず 500。例外の中身は `console.error` に出し、応答には入れない）。

### サーバーに保存するデータと保存期間

| どこ | 何を | いつまで |
|---|---|---|
| GameRoom（部屋ごと。`room.js`） | 部屋の状態1件（キー `st`）：部屋コード・設定・鍵・参加者（名前・合言葉・手札・自作カード・**下書き**・出したカード・投票・得点・名前を変えた時刻）・お題と短所の山・履歴・読み込んだ共有デッキ・**ホストが外した人の合言葉の SHA-256**（20人分まで）。ほかに次に起きる時刻（alarm） | **誰もつながっていない状態が20分続いたら** `deleteAll()` で消す（`limits.js` の `TIMING.idleCloseMs`。最後の人が切断した時刻から。一度も誰も来なかった部屋は作った時刻から）。つながっている人がいる間は消さない |
| Matchmaker（全体で1つ。`matchmaker.js`） | ストレージには次の起床時刻（alarm）だけ。待っている人の名前と待ち始めた時刻は WebSocket に付けた attachment に持つ | 部屋に送り出すか、切断したら使わなくなる |
| Board（全体で1つ。`board.js`） | お問い合わせ：種類・本文（2000文字まで）・返信先（200文字まで。任意）・受け付けた時刻 | 運営者が `/api/admin/delete` で消すまで。最大500件 |

- IP アドレスはストレージに保存しません。IP アドレスで数える回数制限は、Cloudflare の Rate Limiting（下の「回数制限」）か、Worker・Board のメモリの上だけで数えます。
- 部屋の状態の合言葉は、そのまま（UUID）保存しています。外した人の合言葉だけは SHA-256 にして覚えます（`auth.js` の `sha256Hex()`）。
- `online/core/wrangler.jsonc` で `observability`（Workers Logs）を有効にしています。Cloudflare のダッシュボードに要求の記録と `console.error` の出力が残ります（記録される項目と保存期間は Cloudflare の仕様によります）。WebSocket の URL には部屋コードだけが入り、合言葉と名前は入りません。

### 入力の検証と上限

上限の数値は `limits.js` にまとめています。人が入れた文（名前・自作カード・JOKER の文・共有デッキの追加カード）は、すべて `shared/text.js` の `cleanText()`（`text.js` が出し直す）を通します。

- **`cleanText()`**：先に上限の8倍で切る → 制御文字・見えない文字を削除 → NFKC → もう一度削除 → URL らしい部分を削除 → 空白をまとめる → 決まった言葉を同じ長さの「＊」に置き換え → 文字数で切る。
  見えない文字は、Unicode の `Default_Ignorable_Code_Point` すべてと、制御文字・ソフトハイフン・ハングルの埋め字・タグ文字・方向制御文字・ゼロ幅文字・BOM です（NFKC で見えない文字に変わるものがあるので、前後2回消す）。HTML の記号は消さず、画面の `esc()` で無害にします。
- **名前**：12文字まで。空なら「プレイヤーN」（ランダムマッチでは「プレイヤー」）。CPU の名前（`CPU A` など）は名乗れない。同じ名前には番号を付ける（`phases.js` の `addPlayer()`・`uniqueName()`）。
- **名前の変更**（`rename`）：ロビーだけ。実際に変わった回を数えて、1人1分に5回まで（`phases.js` の `renamePlayer()`、`RENAME_PER_MIN`）。
- **自作カード**：1人3枚まで・1枚30文字まで。種類は `flaw` 以外はすべて長所。空になったものは捨てる。自作の短所は全員で回数（3枚）まで（`rules.js` の `customFlawLimit()`）。N長2短でも伏せる2枚目の短所には自作の短所を使わない（`phases.js` の `setupRound()`）ので、自作の短所は必ずどこかの回の表のお題に出ます。
- **JOKER の文**：30文字まで（`phases.js` の `submitSelection()`）。
- **WebSocket のメッセージ**（`room.js` の `webSocketMessage()`、`handlers.js`）：
  - 1通 20000 文字を超えたら 4009 で閉じる。文字列でないもの・JSON として読めないもの・オブジェクトでないものは無視
  - 送る回数：`hello` の前は接続ごとに（`hello` を含めて）5通まで、`hello` の後は参加者ごとに1秒10通・1分120通まで。超えたら 4008 で閉じる
  - `hello` が10秒以内に来なければ 4408 で閉じる。`hello` の前のメッセージは読まない
  - 受け付ける `type` は `rename`・`lock`・`settings`・`deck`・`addCpu`・`kick`・`start`・`custom`・`draft`・`select`・`vote`・`ready`・`leave` だけ（ほかは無視。`{"type":"ping"}` は Durable Object を起こさずに `pong` を返す）
  - ホストだけの操作（`lock`・`settings`・`deck`・`addCpu`・`kick`・`start`）は `hostId` と一致するかで確かめる
  - 設定は決まった値だけ受け付ける：ルールは `normal`・`blackjack`、JOKER は真偽値、時間は 60・90・120 秒
  - 出すカードの番号は整数で手札の範囲内のものだけ、矛盾するカードは拒否、投票先は部屋にいる参加者だけ、1回戦に1回だけ（`phases.js` の `submitSelection()`・`castVote()`）
  - 処理は部屋ごとに1つずつ順に行い、例外が起きたら状態を処理の前に戻す（保存も配信もしない）
- **部屋への参加**（`room.js` の `hello()`）：合言葉が一致すれば同じ人として戻れる。一致しない・無い場合は、外された人の合言葉なら 4003、鍵がかかっていれば 4005、ランダムマッチの部屋か対戦中なら 4000、4人いれば 4000 で閉じ、どれでもなければ新しい参加者として入れる。同じ人の古い接続は 4001 で閉じる。
- **共有デッキのコード**（`deckcode.js`。中身は1台版と同じ `shared/deckcode.js`）：長さ16000文字まで・展開後64KB まで（展開しながら数えて超えたら止める）・追加カードは200枚まで・1枚は長さを切ってから `cleanText()` を通して40文字まで。外す番号は整数で範囲内のものだけ。版 `v` が1でなければ読まない。
- **お問い合わせ**（`board.js`・`contact.js`）：要求の本文は16KB まで（超えたら 413）。JSON のオブジェクトでなければ 400。本文は NFKC・制御文字と見えない文字の削除・2000文字まで、空なら 400。返信先は同じ掃除で200文字まで。種類は決まった3つ以外は「その他」。

### 部屋コードと ID（`codes.js`）

- 部屋コードは、読み間違えやすい `0`・`O`・`1`・`I`・`L` を除いた31文字から5文字。参加者 ID は `p`（人）・`c`（CPU）と英小文字・数字8文字（`randomId()`）。
- どちらも `crypto.getRandomValues` で作り、剰余の偏りが出ないように端数の乱数は捨てて引き直します。部屋コードがほかの部屋と重なったら5回まで作り直します（`rooms.js`）。
- 合言葉は `crypto.randomUUID()` です（部屋を立てる方式は `phases.js` の `addPlayer()`、ランダムマッチは `matchmaker.js`）。

### ホストの権限と部屋の鍵

- **ホストの引き継ぎ**：ホストが切断してから30秒（`TIMING.hostGraceMs`）たつまでは、誰が入室しても「開始」「もう一度」を押しても、ホストを移しません。30秒たつと、つながっている人のうち入った順で最初の人へ移します。30秒たったあとに「開始」「もう一度」を押した人がいればその人へ移して処理し、その処理が失敗したら（人数・デッキが足りないなど）ホストも元へ戻します（`handlers.js` の `takeover`、`phases.js` の `hostTransferDue()`・`pickHost()`）。入室の場ではホストを移しません（`room.js` の `hello()`）。入り直しを繰り返して、切断したばかりのホストから権限を横取りできないようにするためです。
- **外す（kick）**：ロビーでホストだけ。外した人の合言葉の SHA-256 を覚え、その合言葉でつなぎ直そうとしたら 4003 で閉じます。**ただし、合言葉を捨てれば（ブラウザの保存を消す・別の端末にする）別人として入り直せます。** そのためにホストの「🔒 新しい人を入れない」（鍵）があります。
- **鍵**（`lock`）：ホストだけ・ロビーでも対戦中でも切り替えられます。鍵の間は、合言葉で戻る人のほかは 4005 で閉じます（`room.js` の `hello()`・`phases.js` の `setLocked()`）。鍵は state の `locked` で全員に見えます。

### 他の人に見せるもの（`view.js` の `viewFor()`）

ゲームの状態はすべてサーバーが持ち、各参加者にはその人が見てよいものだけを送ります。`state` を送るのは `room.js` の `broadcast()` だけで、必ず `viewFor()` を通します。

- 自分の手札・自作カード・下書きは自分にだけ。**他人の手札は枚数も送りません**（出した枚数が投票の前に分かってしまうため）。
- 他人の出したカードは投票の段階から。それまでは「出したかどうか」だけ。
- 伏せた2枚目の短所（N長2短）は、めくられるまで中身を送らない。
- 誰が誰に投票したかは開票の後から。投票中は「投票したかどうか」だけ。
- 合言葉（token）・外した人の一覧・これから出す短所の山・共有デッキのカードの中身（枚数だけ送る）は `viewFor()` に入れません。合言葉は本人がつないだときの `joined`（`room.js`）とランダムマッチの `matched`（`matchmaker.js`）で本人にだけ送ります。
- 自作のカード（長所・短所）は、作った人の名前を添えて全員に見せます（`by`）。

### 回数制限

| 何を | どこで | 上限 | 超えたら |
|---|---|---|---|
| 部屋の作成 | IP ごと（`RL_CREATE`） | 1分10回 | 429 `rate` |
| ランダムマッチへの接続 | IP ごと（`RL_MATCH`） | 1分30回 | 429 `rate` |
| 部屋の WebSocket と `/api/rooms/<コード>`（合わせて） | IP ごと（`RL_JOIN`） | 1分120回 | 429 `rate` |
| 運営者用の入口 | IP ごと（`RL_ADMIN`） | 1分10回 | 429 `rate` |
| 稼働確認 `/api/health` | IP ごと（`RL_HEALTH`） | 1分120回 | 429 `rate` |
| 部屋の WebSocket のメッセージ | 参加者ごと（`hello` の前は接続ごと） | 1秒10通・1分120通（`hello` の前は5通） | 4008 で閉じる |
| ランダムマッチの WebSocket のメッセージ | 接続ごと | `hello` の前は5通・後は1秒10通 | 4008 で閉じる |
| 名前の変更 | 参加者ごと | 1分5回 | 保存せず `error` |
| 部屋の状態の保存（書き込み） | 部屋ごと | 1分60回 | その場では保存せず、1分の終わりにまとめて保存（状態は失わない） |
| お問い合わせ | IP ごと（Board のメモリ） | 1時間5件 | 429 |
| 受付箱全体 | Board | 500件 | 503 |

- IP ごとの数え方（`ratelimit.js`）：Workers の Rate Limiting バインディング（`wrangler.jsonc` の `ratelimits` の `RL_CREATE`・`RL_MATCH`・`RL_JOIN`・`RL_ADMIN`・`RL_HEALTH`）で数えます。鍵は `CF-Connecting-IP` です。Cloudflare の拠点ごとの、おおよその数え方です。
  バインディングが無い設定のときだけ、Worker の isolate のメモリの上で数えます（isolate が入れ替わると数え直し）。バインディングの呼び出し自体が失敗したときは、遊べなくならないように通します（`console.error` に出す）。
- 参加者ごとのメッセージ数とお問い合わせの回数は、Durable Object のメモリの上だけで数えます。Durable Object がメモリから外れると数え直しになります。

### 運営者用の入口と合言葉

- 合言葉 `ADMIN_TOKEN` は Cloudflare の secret（`npx wrangler secret put ADMIN_TOKEN`）で Worker に渡します。リポジトリには入っていません。手元で動かすときは `online/core/.dev.vars` に書き、このファイルは `.gitignore` で除外しています（`.gitignore`・`online/.gitignore`）。`ADMIN_TOKEN` が設定されていなければ常に 403 です。
- 確認は `auth.js` の `bearerMatches()` です。届いた `Authorization` ヘッダと `"Bearer " + ADMIN_TOKEN` の両方を SHA-256 にして長さをそろえ、かかる時間が中身によらない比べ方（`crypto.subtle.timingSafeEqual`）で比べます。その前に IP ごとの回数制限（`RL_ADMIN`、1分10回）があります。
- 運営者用の `online/scripts/admin.sh` は、合言葉をリポジトリの外のファイル（既定は `~/.config/n1tan-online/admin_token`）から読みます。配布用の zip には `admin.sh` と `.dev.vars` を入れません（`online/scripts/pack.sh`）。

### CORS

- CORS のヘッダを付けるのは `/api/health` の `Access-Control-Allow-Origin: *` だけです。ほかの `/api/*` には付けないので、別のサイトのページからブラウザで中身を読むことはできません。

### 配布 zip と公開するフォルダ

- 自分でホストする人向けの zip（`online/scripts/pack.sh`）は、作業ツリーではなく **コミット済みの中身（`git archive HEAD`）から作ります**。コミットしていない変更・手元の秘密・生成物は入りません。
  入れるのは `README.md`・`core/`・`site/`・試験用の項目を外した `package.json` と、それに合わせた `package-lock.json`（`scripts/prune-lock.mjs` がネットワークを使わずに元の lock から作る。wrangler はリポジトリの lock と同じ版に固定）です。
  `node_modules`・`.wrangler`・`.dev.vars`・`admin.sh`・試験（`test/`・`e2e/`・`wrangler.test.jsonc`・`wrangler.e2e.jsonc`）は入れません。
  zip の中の `core/wrangler.jsonc` の `MAINTENANCE` は、リポジトリで `"1"` にしていても必ず `"0"` にします（できなければ失敗します）。
- `node scripts/check-public-dirs.mjs` は、Cloudflare に上げるフォルダ（`local/public/`・`online/site/public/`・`online/site/functions/`）に、許した種類の外のファイル（文書・`.env`・`.dev.vars`・`package.json`・ソースマップ・隠しファイルなど）が無いかを、git の管理分と**ディスク上の実際の中身の両方**で確かめます（デプロイはディスクから上げるため）。生成物として許すのは `online/site/public/download/*.zip` だけです。CI でも回します。

---

## 4. 既知の制限・弱いところ

直していない点・直せない点を、そのまま書きます。

1. **1日の無料枠の総量は守り切れません。** IP ごとの回数制限は1つの IP アドレスからの量を抑えるだけで、Cloudflare の拠点ごとのおおよその数え方です。多くの IP アドレスから送られれば、Workers・Durable Objects の無料枠を使い切って、その日はほかの人が遊べなくなります。
   無料プランで動かしているので、上限に達してもその日は使えなくなる（日本時間の午前9時に戻る）だけで、請求は来ません（`docs/OPERATIONS.md` の「5. 費用」）。
2. **鍵をかけるまでは、部屋コードを知っている人はロビーの部屋に入れます。** 招待 URL・部屋コードを知っている人が入る、という作りのためです。部屋コードは31種類の文字の5文字で、`/api/rooms/<コード>` で部屋の有無・段階・人数を問い合わせられます（IP ごとに1分120回まで）。
3. **外す（kick）だけでは、同じ人を締め出せません。** 覚えているのは合言葉のハッシュなので、合言葉を捨てれば別人として入り直せます。締め出すには鍵をかけます。
4. **Origin の確認は「ブラウザから別のサイト経由で使われないように」するためのものです。** `Origin` ヘッダの無い要求は通すので、ブラウザ以外のプログラムからは、ブラウザと同じこと（部屋の作成・参加・ランダムマッチ・お問い合わせの送信）ができます（`index.js` の `originOk()`）。
5. **サーバーのコードが公開中のものと同じかは、外から確かめられません。** 画面の静的ファイルは `scripts/verify-deploy.sh` で、公開中のファイルとリポジトリの SHA-256 を比べられます。`online/core/` と `online/site/functions/`（サーバー側）は外から取り出す方法がありません。`_headers` は `curl -I` で応答のヘッダとして見られます。
6. **合言葉はブラウザと部屋の保存にそのまま残ります。** 合言葉を知っている人は、その参加者としてつなぎ直せます。ブラウザでは起動時に12時間・20件を超えたものを消し、部屋はサーバーで（誰もいない状態が20分続いたら）消えます。CSP とエスケープで、画面からスクリプトで読み出されないようにしています。
7. **言葉の伏せ字は決まった一覧との一致だけです**（`shared/text.js` の `NG_WORDS`）。言い換え・当て字は防げません。
8. **お問い合わせの回数制限はメモリの上だけで、受付箱は500件で締め切ります。** 多くの IP アドレスから送られると受付箱がいっぱいになり、運営者が消すまでほかの人が送れなくなります。返信先（メールアドレスなど）は、書いた場合は運営者が消すまでサーバーに残ります。
9. **回数制限の一部はメモリの上だけです**（参加者ごとのメッセージ数・Rate Limiting のバインディングが無い設定での IP ごとの数）。Durable Object や isolate が入れ替わると数え直しになります。Rate Limiting の呼び出しが失敗したときは通します。
10. **無料枠切れの見分けは推定です。** Durable Objects の例外の文面に決まった形が無いので、`errors.js` は印と特有の文面で 503 `capacity` と 500 `internal` を分けています。見分けられないものは 500 です。また `/api/health` は Durable Object を呼ばないので、Durable Objects の無料枠が尽きていても ok を返します。
11. **つながっている人がいる部屋は消えません。** 片付けは「誰もつながっていない状態が20分続いたら」で、部屋の寿命の上限はありません。

---

## 5. 確かめ方

`online/` で `npm ci`（または `npm install`）をしてから実行します。

- 単体テスト：`npm test`（`online/test/*.test.js`。`cleanText()`・`viewFor()` が他人の手札・枚数・合言葉・下書きを渡さないこと・共有デッキの上限・部屋コードの形・`esc()`・回数制限・合言葉の比べ方・停止モードなど）
- 結合テスト：`npm run test:integration`（`online/test/integration/`。手元に `wrangler dev`（`core/wrangler.test.jsonc`）を立て、本物の WebSocket と Durable Objects で、hello・閉じる番号・ホストの引き継ぎ・鍵・405・403・429・停止モード・部屋の片付け・再起動からの復帰・ストレージへの書き込みの回数などを確かめる。ポートは 8791、`IT_PORT` で変えられる）
- 通し試験：`npm run e2e`（`online/e2e/`。Playwright で両方の版を3ブラウザ × 2画面幅で遊び、コンソールエラー・外部への通信・XSS などを確かめる）
- 公開するフォルダの検査：`node scripts/check-public-dirs.mjs`（リポジトリのルートで）
- `shared/` の写しの検査：`node scripts/sync-shared.mjs --check`（リポジトリのルートで）
- 公開中の画面のファイルとの照合：`sh scripts/verify-deploy.sh`（リポジトリのルートで）
- 手元で動かす：`cd online && npm run dev` で http://localhost:8787 。1台で遊ぶ版は `node scripts/serve-static.mjs local/public 8000` で http://127.0.0.1:8000 （本番と同じ CSP などのヘッダを付けて配ります）。
