# N長1短ゲーム（非公式ファンメイド版）のソース

## 1. これは何か

YouTube チャンネル『どんじゃす』の [#16「たむらさんが作ってきたカードゲームが面白すぎる」](https://www.youtube.com/watch?v=XOJwDgUwL_M) で、たむらかえさんが発案されたカードゲーム『N長1短ゲーム』を、ブラウザで遊べるようにしたものです。

一視聴者が作った**非公式のファンメイド版**です。どんじゃすのお二人・番組・関係者の方とは関係がなく、公認や監修を受けたものでもありません。ゲームの原案と、番組に由来するカードの内容の権利は、それぞれの権利者に帰属します。

公開しているのは次の2つです。

| 版 | 公開先 | このリポジトリの場所 |
|---|---|---|
| 1台で遊ぶ版 | https://n-cho-1-tan.pages.dev | `local/` |
| オンライン版（N長1短 online） | https://n-cho-1-tan-online.pages.dev | `online/` |

このリポジトリは、安全性を確かめていただくために読みやすく整理し、監査で見つかった点を直したものです（経緯は「8. 履歴の読み方」）。セキュリティに関わる事実（保存するデータ・通信先・入力の検証など）は [SECURITY.md](SECURITY.md) に、コードの場所を添えてまとめています。

## 2. 遊び方（要約）

- お題として**テーマ**（採用面接・友達・恋人・ルームメイト・仕事相手）と、強烈な**短所**が1枚出ます。対戦は全3回戦で、多く勝った人が優勝です。
- 各自が手札の**長所**カードを1枚以上出し、「この人なら許せる」と思わせます。手札10枚を3回戦でやりくりするので、少ない枚数で納得させるほど有利です（オンライン版は、残りの回戦の分を残すため1回に出せるのは「手札 −（残りの回戦 − 1）」枚まで。出せるカードが無い回はパスで、投票の候補から外れます）。
- 短所と完全に矛盾する長所（例：「キレやすい」と「絶対に怒らない」）は出せません。
- 全員で一番納得した回答に投票します（自分にも入れられます）。
- 追加ルール：**N長2短（ブラックジャック）**は2枚目の短所が伏せられていて、出し終えた後にめくられます。**ジョーカー**は自由に書ける長所カードです。

版ごとの違い：

- **1台で遊ぶ版**：ソロモード（1人でお題に答え、結果を画像にして SNS で共有）と、対戦モード（1台の端末を回して2〜4人・全3回戦。CPU も入れられる。手札10枚を3回戦でやりくりし、1回に出せるのは「あと○回戦あるので、今回は○枚まで」の上限まで。出せるカードが無い回は「パス（出せるカードなし）」で、投票の候補から外れる）。はじめての人向けの遊び方ガイド（紙芝居）・テーマと回戦のカットイン・初回だけのヒントがあります。カードの追加・削除（デッキ編集）と、デッキを URL で共有する機能があります。
- **オンライン版**：それぞれのスマホ・PC から同じ部屋に入って遊びます。部屋を作って部屋コードを送るか、ランダムマッチ（足りない人数は CPU）。対戦の前に、自分で考えた長所・短所を3枚まで入れられます。

## 3. 全体の構成

```mermaid
flowchart LR
  subgraph L["1台で遊ぶ版（local/）"]
    LB["ブラウザ"] -- "最初に HTML・CSS・JS を読むだけ" --> LP["Cloudflare Pages<br>（静的ファイル）"]
  end
  subgraph O["オンライン版（online/）"]
    OB["ブラウザ"] -- "画面（HTML・CSS・JS）" --> OP["Cloudflare Pages<br>site/public"]
    OB -- "/api/*（HTTP・WebSocket）" --> OF["Pages Functions<br>site/functions/api/[[path]].js"]
    OF -- "サービスバインディング CORE<br>（中身はそのまま渡す）" --> OW["Worker<br>core/src/index.js"]
    OW --> R["Durable Object GameRoom<br>1部屋に1つ（room.js）"]
    OW --> M["Durable Object Matchmaker<br>全体で1つ（matchmaker.js）"]
    OW --> BD["Durable Object Board<br>お問い合わせの受付箱・全体で1つ（board.js）"]
  end
```

文字で書くと次のとおりです。

```
1台で遊ぶ版:  ブラウザ ──(最初の読み込みだけ)──> Cloudflare Pages の静的ファイル
              遊んでいる間はサーバーと通信しない。ゲームはすべてブラウザの中で進む。

オンライン版: ブラウザ ──画面──> Cloudflare Pages（site/public）
              ブラウザ ──/api/*──> Pages Functions ──CORE──> Worker（core）──> Durable Objects
                                                                            ├ GameRoom（部屋ごと）
                                                                            ├ Matchmaker（ランダムマッチ）
                                                                            └ Board（お問い合わせの受付箱）
              ゲームの状態はすべてサーバー（GameRoom）が持ち、各ブラウザにはその人が見てよいものだけを送る。
```

core の Worker は公開 URL を持たず（`core/wrangler.jsonc` の `workers_dev: false`・`preview_urls: false`）、Pages からサービスバインディング経由でだけ呼ばれます。

## 4. ディレクトリ構成

```
README.md                       このファイル
SECURITY.md                     セキュリティに関わる事実のまとめ（コードの場所つき）
docs/
  PROTOCOL.md                   オンライン版の画面とサーバーの通信の取り決め（v2。HTTP・WebSocket・閉じる番号・停止モード）
  OPERATIONS.md                 運営の手順（緊急停止・ロールバック・申し出への対応・公開・費用）
.github/workflows/ci.yml        CI（下の「CI」）
scripts/
  verify-deploy.sh              公開中のサイトの画面のファイルが、このリポジトリと同じかを SHA-256 で確かめる
  check-public-dirs.mjs         Cloudflare に上げるフォルダに、上げてはいけないファイル（文書・.env・package.json など）が無いかを確かめる
  sync-version.mjs              版番号を online/package.json の version から画面・サーバー・文書・試験に写す。--check で写しが同じか・ほかの場所に版番号の手書きが無いかを確かめる
  release-check.mjs             本番に出す前の検査（タグ・CHANGELOG・push・CI）。npm run deploy:core / deploy:site / deploy:local が最初に実行する
  sync-shared.mjs               shared/ を2か所（local/public/js/shared/ と online/core/src/shared/）へ、shared/ui/ を両方の版の画面（js/ui/ と ui.css）へ写す。--check で写しが同じか確かめる
  sync-shared.json              写す先の一覧
  serve-static.mjs              手元の確認用の静的サーバー（127.0.0.1 だけ。_headers の CSP などを付け、無いパスには 404.html を返す。本番と同じ）
shared/                         両方の版で使うものの正本（ここだけを直し、sync-shared.mjs で写す）
  cards.js                      カードのデータ（ポジション・短所・長所・矛盾の組・CPU 用の語）
  deckcode.js                   デッキ編集の形の正規化と、共有デッキのコード（#deck=）の作成・読み込み
  text.js                       HTML エスケープ esc() と入力の掃除 cleanText()（制御文字・見えない文字・URL・NG ワード）
  limits.js                     共有デッキの上限（online/core/src/limits.js から sync-shared.mjs が作る）
  ui/                           両方の版の画面で同じ役割の部品（同じ見た目・同じ文・同じ並びにするため）
    parts.js                    部品の HTML（上の帯・回戦の帯・テーマの行・短所のカード・ヒント・手札・投票・開票・最終結果・遊び方ガイド・カットイン）
    cutin.js                    カットインと N長2短の短所②をめくる演出の出し方（順番・時間・タップで先へ・動きを減らす設定）
    ui.css                      部品の見た目（各版の style.css の後に読み込む）
  package.json                  shared/ を Node から ES modules として読むためだけのもの
local/package.json              local/public/js を Node のテスト（online/test）から import するためだけのもの（"type": "module"）
local/public/                   1台で遊ぶ版（このフォルダをそのまま静的配信する）
  index.html                    画面の骨組み・ダイアログ（ルール説明・デッキ編集・確認・コピー）。インラインのスクリプト・style 属性・onclick は無い
  404.html                      存在しないパスで返すページ（トップへのリンクだけ。スクリプトなし・CSS は /style.css）
  style.css                     見た目（両方の版で同じ部品の見た目は ui.css。shared/ui/ui.css の写し）
  _headers                      Cloudflare Pages の応答ヘッダ（CSP・nosniff・Referrer-Policy・Permissions-Policy）
  favicon.ico ほか              ファビコン（favicon.ico・favicon-32.png・apple-touch-icon.png）と、共有したときの画像（ogp.png・1200×630）
  robots.txt / sitemap.xml      検索エンジン向けの案内（公式のサイトだけ。配布 zip には入れない）
  js/                           ES modules（main.js が入口）
    main.js                     起動と、画面の操作の受け付け（document への委譲。ボタンは data-action で区別する）
    state.js                    ゲームの状態（state 1つ）と定数
    rules.js                    ゲームの決まり（純粋な関数：手札・矛盾・必要な枚数・名前の既定値・順位・集計・投稿文）
    cpu.js                      CPU の考え方（出すカード・JOKER の文・投票）
    solo.js / multi.js          ソロモード / 対戦モード（1台を回して遊ぶ）の進行
    deck.js                     デッキ編集と、デッキを URL（#deck=）で共有する仕組み
    storage.js                  localStorage の読み書き（キーは4つだけ）
    share-image.js              ソロの結果の画像（canvas）
    render.js                   描画の土台（画面の切り替え・フォーカス・誤タップ防止・上の帯と下の帯）
    ui.js                       ダイアログ・トースト・読み上げ・コピー
    sfx.js / fx.js              効果音（Web Audio API でその場で合成） / 演出（紙吹雪・光の粒・揺れ。「動きを減らす」設定では出さない）
    views/                      各画面の HTML（title / solo / multi / deck / parts）。文字はすべて esc()、数は Number() を通す
    shared/                     shared/ の写し（直接は直さない）
    ui/                         shared/ui/ の写し（直接は直さない）
online/                         オンライン版
  README.md                     配布 zip に入る手順書（自分でホストする人向け）
  package.json                  npm run dev / test / test:integration / e2e / deploy:core / deploy:site / deploy:local / deploy:staging / pack / release:check。版番号の正本（version）
  package-lock.json             依存（wrangler と、試験用の @playwright/test）の版を固定する
  playwright.config.js          通し試験（E2E）の設定
  core/                         Worker と Durable Objects（サーバー側）
    wrangler.jsonc              本番の設定（Durable Objects の binding・migrations・IP ごとの回数制限 RL_*・MAINTENANCE・Workers Logs）
    wrangler.dev.jsonc          手元で動かす設定（npm run dev。画面も同じ Worker から配る。DEV_ALLOW_LOCALHOST=1）
    wrangler.test.jsonc         結合試験（npm run test:integration）専用。時間を短くし（TEST_TIMING）、RL_ADMIN だけ小さくして 429 を確かめる
    wrangler.e2e.jsonc          通し試験（npm run e2e）専用。wrangler.dev.jsonc と同じで、IP ごとの回数の上限だけ大きい
    src/
      index.js                  入口。/api/* の道とメソッドの表・Origin の確認・IP ごとの回数制限・運営者用の入口・停止モード
      room.js                   GameRoom（1部屋に1つ）：接続（hello）・回数の制限・保存・アラーム・配信の「配線」だけ
      handlers.js               部屋の WebSocket のメッセージの種類ごとの検証と処理の表（ホストだけの操作・段階・ホストの引き継ぎ）
      phases.js                 部屋の状態の作成と、段階の進め方（参加・名前の変更・鍵・自作カード・下書き・提出・投票・開票・締め切り）
      view.js                   各参加者に送る state を作る（秘密を出さない境界）
      rules.js                  状態を進めない判定と配り方（矛盾・手札の枚数・必要な短所の数・自作の短所の上限・デッキの不足）
      cpu.js                    CPU の名前・出すカード・JOKER の文・投票先
      matchmaker.js             Matchmaker（全体で1つ）：ランダムマッチの待ち合わせ
      board.js                  Board（全体で1つ）：お問い合わせの受付箱と、その回数制限
      contact.js                お問い合わせの文の掃除と、要求の本文を上限つきで読む小道具
      rooms.js                  部屋（GameRoom）を新しく作る（部屋コードが重なったら作り直す）
      codes.js                  部屋コード（5文字）と参加者 ID（randomId）を作る・形を確かめる
      auth.js                   運営者用の合言葉の比べ方（SHA-256・一定時間）と、外した人の合言葉のハッシュ
      ratelimit.js              IP ごとの回数制限（Rate Limiting バインディング。無ければ isolate の中で数える）
      errors.js                 例外の見分け（503 capacity か 500 internal か）
      maintenance.js            緊急停止（停止モード）
      limits.js                 入力の上限・時間・回数の制限の一覧（数値はすべてここ）
      appid.js                  アプリの名前と版（/api/health と state が返す）
      game.js                   互換用。上のファイルの名前を集めて出し直すだけ
      text.js / data.js / deckcode.js  shared/ の text.js・cards.js・deckcode.js を出し直すだけの薄いファイル
      shared/                   shared/ の写し（直接は直さない）
  site/                         Cloudflare Pages（画面）
    wrangler.toml               Pages の設定（core へのサービスバインディング CORE）
    functions/api/[[path]].js   /api/* を core へそのまま渡す（1行）
    public/
      index.html                ゲームの画面の骨組み・ルール説明・確認のダイアログ
      terms.html / selfhost.html  免責事項・データの扱い・お問い合わせ / 自分でホストする方法
      404.html                  存在しないパスで返すページ（スクリプトなし）
      style.css / online.css / doc.css  見た目（doc.css は terms.html・selfhost.html 用）
      ui.css                    1台版と同じ部品の見た目（shared/ui/ui.css の写し。直接は直さない）
      _headers                  Cloudflare Pages の応答ヘッダ（CSP・Permissions-Policy・nosniff など）
      download/                 配布 zip の置き場（npm run pack が作る。git の管理外）
      js/                       画面のプログラム（ES modules。main.js が入口。window に関数は出さない）
        main.js                 入口・起動（招待 URL ?r= の読み取り）
        events.js               画面の操作の受け口（data-action・data-bind・data-enter を document の1か所で委譲）
        config.js               定数（版・リンク先・公式サーバーかどうか・部屋コードの形）
        storage.js              localStorage の読み書き（キーは5種類だけ。起動時に古い合言葉・形の違う値を消す）
        state.js                画面の状態 S と、そこから読むだけの関数
        util.js                 HTML エスケープ esc()・トースト・読み上げ・コピー
        api.js                  HTTP（/api/health・/api/rooms）
        net.js                  WebSocket の開け閉め・ping・送信
        session.js              画面の流れ（タイトル・マッチング・部屋・つながらない画面）・サーバーからの受信・つなぎ直し
        actions.js              部屋の中での操作（サーバーへ送るメッセージ。送る前に値の形を確かめる）
        draft.js                書きかけをサーバーの下書き（draft）へ送り、読み込み直したときに戻す
        render.js               描画の土台（上のバー・本体・下の決定ボタン・残り時間）
        focus.js                描き直しをまたいでフォーカスを保つ
        modal.js                ルール説明と確認の <dialog>
        guide.js                遊び方ガイド（絵つきの4枚。初めての人に自動で1回だけ）
        cutin.js                テーマ・回戦のカットインと N長2短の短所②をめくる演出（各5秒。タップで先へ。長さはサーバーの state の cutinMs）
        banner.js               画面下のお知らせ（PR。公式サーバーだけ）
        doc.js                  terms.html・selfhost.html の小さな処理（お問い合わせの送信など）
        sfx.js / fx.js          効果音 / 演出（1台版の sfx.js・fx.js と同じ考え方）
        views/                  各画面の HTML（title / room / game / parts）。文字はすべて esc() を通す
        ui/                     shared/ui/ の写し（1台版と同じ部品。直接は直さない）
  scripts/
    admin.sh                    運営者用：受付箱を読む・消す（合言葉はリポジトリの外のファイルから読む）
    pack.sh                     配布 zip を作る（コミット済みの中身から。下の「自分でホストする」）
    prune-lock.mjs              配布 zip 用の package-lock.json を作る（wrangler とその依存だけを残す）
  test/                         単体テスト（npm test。node:test）と結合テスト（test/integration/。npm run test:integration）
  e2e/                          通し試験（npm run e2e。online/・local/ が各版、servers/ が試験用サーバー、support/ が共通の仕組み）
```

## 5. 通信と保存データ（要約）

詳しくは [SECURITY.md](SECURITY.md) と [docs/PROTOCOL.md](docs/PROTOCOL.md) を見てください。

- **1台で遊ぶ版**は、ページを読み込んだ後はサーバーと通信しません。保存するのはブラウザの localStorage の `n1tan.deck.v1`（デッキ編集の内容）・`n1tan.sound.v1`（音の ON/OFF）・`n1tan.guide.v1`（遊び方ガイドを見たか）・`n1tan.hints.v1`（初回だけのヒントを見たか）だけです。デッキの共有 URL は中身を URL の `#` の後ろに入れるので、サーバーへは送られません。
- **オンライン版**の通信先は、画面を配っている同じサーバーの `/api/*` だけです。合言葉と名前は URL に載せず、つないだ後の最初のメッセージ（`hello`）で送ります。
- オンライン版のサーバーが保存するのは、部屋の状態（名前・手札・自作カード・下書き・投票・得点など。誰もつながっていない状態が約20分続くと消える）と、お問い合わせ（運営者が消すまで残る）です。
- オンライン版のブラウザに保存するのは、名前・部屋に戻るための合言葉（12時間・20件を超えたら消す）・お知らせを閉じた時刻と、遊び方ガイド・初回のヒントを見た印（値は "1" だけ）です。
- どちらの版も Cookie・アクセス解析・広告の配信網・外部のスクリプトやフォントは使っていません（公式サーバーのオンライン版に出るお知らせ（PR）については「7. 使うときのお願い」）。

## 6. 動かし方・テスト・デプロイ

必要なもの：Node.js 22.19 以上（オンライン版と試験だけ。使っている wrangler 4.173.1 の要件。1台で遊ぶ版は静的ファイルなので不要）。

### 1台で遊ぶ版

`local/public` を静的ファイルとして配れば動きます（ES modules なので file:// で直接開くのでは動きません）。手元では、本番と同じ CSP などのヘッダ（`_headers`）を付けて配る次のサーバーを使ってください。

```
node scripts/serve-static.mjs local/public 8000
# ブラウザで http://127.0.0.1:8000/ を開く
```

カードのデータ・共有デッキのコード・入力の掃除・両方の版で同じ画面の部品（`shared/ui/`）は `shared/` が正本です。直したら写しを作り直し、テストを流します。

```
node scripts/sync-shared.mjs          # shared/ を local/public/js/shared/ と online/core/src/shared/ へ、shared/ui/ を両方の画面へ写す
node scripts/sync-shared.mjs --check  # 写しが shared/ と同じか（違えば終了コード 1）
cd online && npm test                 # 1台版の決まり・CPU・結果画像の並べ方・共有デッキのコードのテストも入っている
```

### オンライン版

```
cd online
npm ci                     # 依存を package-lock.json のとおりに入れる
npm run dev                # http://localhost:8787 で画面とサーバーが両方動く（Ctrl + C で止まる）
npm test                   # 単体テスト（node:test）
npm run test:integration   # 結合テスト（手元に wrangler dev を立て、本物の WebSocket と Durable Objects で確かめる）
```

- `npm run dev` は `core/wrangler.dev.jsonc` を使い、`--ip 0.0.0.0` で起動するので、同じ Wi-Fi のほかの端末からも `http://（PC の IP アドレス）:8787` で入れます。
- 管理用の受付箱を手元で試すときは、`online/core/.dev.vars` に `ADMIN_TOKEN=（好きな文字列）` を書きます（このファイルは git の管理外です）。
- 結合テストは `core/wrangler.test.jsonc` で `127.0.0.1:8791` に立てます（保存先は毎回の一時フォルダ）。ポートは環境変数 `IT_PORT` で変えられます。

### 通し試験（E2E）

ブラウザで実際に遊ぶ流れを、Playwright で両方の版について確かめます。

```
cd online
npm ci
npx playwright install   # 初回だけ。試験に使うブラウザ（chromium・firefox・webkit）を入れる
npm run e2e              # オンライン版と1台で遊ぶ版の通し試験（3ブラウザ × スマホ幅・PC 幅）
```

- 試験は `online/e2e/`（`online/` がオンライン版、`local/` が1台で遊ぶ版、`servers/` が試験用サーバー、`support/` が共通の仕組み）、設定は `online/playwright.config.js` です。
- `npm run e2e` が試験用のサーバーを自分で立てて、終わったら止めます。オンライン版は `wrangler dev`（`core/wrangler.e2e.jsonc`。`127.0.0.1:8790`。保存先は毎回の一時フォルダ）、1台で遊ぶ版は静的サーバー（`127.0.0.1:8798`）です。ポートは `E2E_ONLINE_PORT`・`E2E_LOCAL_PORT` で変えられます。
- どの試験でも、画面の横のはみ出し・コンソールエラー・意図しない 4xx/5xx・外部ホストへの通信（実際には送らずに止める）を自動で確かめます。
- 一部だけ動かすときは `npx playwright test --project=chromium-mobile` や `npx playwright test e2e/local`。失敗を調べるときは `--trace on` を付けます（既定では取りません）。

### CI

`.github/workflows/ci.yml` で、push と pull request のたびに GitHub Actions が次を回します。デプロイはせず、秘密情報も使いません（試験はその中で立てた手元のサーバーだけを相手にします）。

1. **秘密情報の検査**：gitleaks でリポジトリの全履歴に鍵・トークン・パスワードの類が無いかを調べる（別のジョブ）
2. `npm ci`（Node 22・`online/` で実行）
3. **公開フォルダの検査**：`node scripts/check-public-dirs.mjs`（Cloudflare に上げるフォルダに文書・`.env`・`package.json` などが無いか。git の管理分とディスク上の中身の両方）
4. **shared の写しの検査**：`node scripts/sync-shared.mjs --check`
5. **単体テスト**：`npm test`
6. **結合テスト**：`npm run test:integration`
7. **通し試験**：`npx playwright install --with-deps` → `npm run e2e`

通し試験が失敗したときは、スクリーンショットと見張りの記録を成果物（`e2e-test-results`）に7日残します。

### 自分の Cloudflare にデプロイする（自分でホストする）

配布 zip を使う手順は [online/README.md](online/README.md)（zip に入る手順書）と、画面の「自分でホストする方法」（`selfhost.html`）にあります。このリポジトリから直接置くときは次のとおりです。

```
cd online
npm ci
npx wrangler login
(cd core && npx wrangler deploy)                      # Worker と Durable Objects・IP ごとの回数制限
npx wrangler pages project create （名前） --production-branch main
# site/wrangler.toml の name を（名前）に書き換えて、コミットしてから
sh scripts/pack.sh && (cd site && npx wrangler pages deploy --branch main)   # 配布 zip を作り直してから、画面と Pages Functions を置く
```

- `npm run deploy:core`・`deploy:site`・`deploy:local` は運営者が公式サイトに出すためのコマンドで、先に `scripts/release-check.mjs`（タグ・CHANGELOG・CI がそろっているか）を通します。自分でホストするときは上のとおり `wrangler` を直接使ってください。
- **IP ごとの回数制限**：`core/wrangler.jsonc` の `ratelimits` に、Rate Limiting のバインディング `RL_CREATE`・`RL_MATCH`・`RL_JOIN`・`RL_ADMIN`・`RL_HEALTH` があります。これを消すと、Worker のメモリの上だけの弱い数え方になります（`core/src/ratelimit.js`）。
  `namespace_id` は同じ Cloudflare アカウントの中で重ならない番号にします（同じ番号を使う Worker どうしは、数えた回数を分け合います）。
- **配布 zip**：`npm run pack`（`deploy:site` も先にこれを実行します）は、`online/scripts/pack.sh` で `site/public/download/n-cho-1-tan-online-v<版>.zip` を作ります。
  - 作業ツリーではなく**コミット済みの中身（`git archive HEAD`）から作る**ので、zip に入れたい変更は先にコミットしてください（`deploy:site` で上げる画面はディスク上のファイルなので、コミットしないと画面と zip の中身がずれます）。
  - zip には `package-lock.json` が入り、wrangler は 4.173.1 に固定されます（zip を展開した人は `npm ci` で同じ版を入れられます）。試験用の項目・`admin.sh`・`.dev.vars`・試験の設定は入りません。
  - zip の中の `core/wrangler.jsonc` の `MAINTENANCE` は、リポジトリで `"1"` にしていても必ず `"0"` になります。
- 受付箱を使う場合だけ、合言葉を `npx wrangler secret put ADMIN_TOKEN`（`online/core` で実行）で設定します。設定しなければ管理用の入口は常に 403 を返します。
- 運営の手順（緊急停止・ロールバックなど）は [docs/OPERATIONS.md](docs/OPERATIONS.md) にあります。

### 公開中のサイトがこのリポジトリと同じか確かめる

```
sh scripts/verify-deploy.sh
```

公開中の2つのサイトから画面のファイル（HTML・CSS・JS など。git が管理しているもの）をすべて取り出し、いま取り出している commit のファイルと SHA-256 を比べて、ファイルごとに一致（OK）か不一致（NG）かを出します。Cloudflare Pages は置いたファイルを手を加えずに配るので、中身が同じならハッシュも一致します。運営者を信用しなくても、誰でも確かめられます。

このスクリプトで確かめられないものもあります。

- **サーバー側のコード**（`online/core/` と `online/site/functions/`）は、外から取り出す方法がありません。公開中のサーバーがこのコードと同じであることは、この方法では証明できません。
- `_headers`（配信の設定）は取り出せませんが、中身はレスポンスのヘッダとして `curl -I https://n-cho-1-tan-online.pages.dev/` で見られます。
- 自分でホストする人向けの配布 zip（git の管理外の生成物）は対象外です。`online/scripts/pack.sh` でこのリポジトリのコミットから作ったものです。

## 7. 使うときのお願い

- 原案のクレジット（たむらかえさん・どんじゃす #16）を消さないでください。
- 販売・広告などで収益を得る使い方はしないでください。
- 権利者の方からお申し出があった場合は、公開を止めてください。

公式サーバー（n-cho-1-tan-online.pages.dev）のオンライン版には、画面下に YouTube チャンネル「LLM実験ノート」へのリンク（PR と表示。× で閉じられる）を1つ出す仕組みがあります（`online/site/public/js/banner.js`。免責事項の「6. お知らせ（PR）と外部リンク」）。**いまは表示していません**（`online/site/public/js/config.js` の `BANNER_ENABLED = false`）。
広告の配信網・追跡のスクリプトは使っておらず、ほかに広告はありません。このお知らせは公式サーバーだけに出し、自分でホストしたサーバーには出ません（`online/site/public/js/config.js` の `IS_OFFICIAL`）。

## 8. 履歴の読み方

本番に出した版には `vX.Y.Z` のタグを付けています。版ごとに変わったことは [CHANGELOG.md](CHANGELOG.md) にあり、GitHub の Releases にも同じものを載せています。
版の出し方とコミットの書き方は [docs/OPERATIONS.md](docs/OPERATIONS.md) の「4. 版を出す」にあります。

- `v0.1.0`（2026-12-12）：取り込みから、安全面の総点検と直しまで（下の 1〜4）
- `v0.2.0`（2026-12-13）：はじめての人向けの改善とルールの変更

`git log --reverse` で古い順に読めます。大きく分けると次の流れです。

1. **取り込み**：最初のコミット（`公開中の版をそのまま取り込む`）は、取り込んだ時点で公開していた版のファイルをそのまま入れたものです。
2. **整理と最初の直し**（`b98c743` まで）：ファイルを役割ごとに分ける整理・テストと文書の追加のほか、動きが変わるものとして「みんなのサーバー」（有志のサーバーの一覧と掲載の申し込み）の機能の削除と、2つの不具合の修正（自作カードの画面の重なり・ルールの説明が開かない）があります。
3. **作り直し**（`6a5e5ec` 以降）：監査の指摘を受けて、動きも含めて大きく作り直しました。担当ごとに枝（`fix-core`・`fix-client`・`fix-local`・`e2e-ci`、最後に `fix-review`）を分けて進め、`integrate` に取り込んでいます。
   - **1台版の作り直し**（`5503d84` など）：ES modules に組み直し、CSP（`_headers`）を付け、監査で見つかった不具合を直した。`404.html` を足した。
   - **サーバーの作り直しと通信 v2**（`6a5e5ec`・`3536656`・`08a90cc`〜`d4eaf69`・`e2884a4` など）：合言葉と名前を URL から `hello` へ移し、閉じる番号を整理した。`game.js` を役割で分け、部屋の配線を作り直した。IP ごとの回数制限・405・500 と 503 の区別・お問い合わせの直し・緊急停止（停止モード）を入れた。
   - **画面の作り直し**（`4db3e9b`・`5738554`・`5e97d91`・`03f4fad`・`b15fce3` など）：インラインのハンドラと style 属性をやめて CSP を付け、通信 v2・自動のつなぎ直し・下書き・停止モードの画面に合わせた。
   - **カードのデータ・入力の掃除の一本化**（`46684a1`）：`shared/` を正本にして2か所へ写す。
   - **試験と CI**：単体テスト・結合テスト（`711ec29`）・通し試験（`bcea302` など）・CI（`70e1dc5`・`c9478d8`）。
   - **運営の文書**：`docs/PROTOCOL.md`・`docs/OPERATIONS.md`。
4. **最終レビューの直し**（`5c82085` 〜 `7cf087b`）：ホストの横取りを防ぐ（30秒の猶予・失敗したら戻す・入室では移さない）、部屋の鍵、N長2短で伏せる短所に自作の短所を使わない、他人の手札の枚数を送らない、見えない文字（Default_Ignorable など）の削除、不具合の例外を 500 internal にする、配布 zip をコミット済みの中身から作り停止モードのまま配らない、公開フォルダの検査でディスク上の中身も見る、`/api/health` は Durable Object を呼ばない、など。

1つのコミットの中身は `git show <コミット>`、まとめての差分は `git diff <最初のコミット> HEAD` で見られます。主なコミットは、本文に直した理由を書いています。
