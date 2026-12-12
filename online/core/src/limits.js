// 上限値・時間・回数の制限をすべてここにまとめる。数値を変えると遊び方やプロトコルの受け付け範囲が変わる。
// 定数だけを置く（timingFrom() だけは、試験用の設定で時間を短くするための小さな関数）。
// どこで使っているかは各定数のコメントを参照。

// --- 部屋の人数・入力の長さ（phases.js / handlers.js / room.js） ---
export const MAX_PLAYERS = 4;                    // 1部屋の人数（CPU を含む）
export const NAME_MAX_LEN = 12;                  // 名前の文字数
export const CARD_MAX_LEN = 30;                  // 自作カード・JOKER の文の文字数
export const CUSTOM_MAX = 3;                     // 1人が入れられる自作カードの枚数（自作の短所は、別に全員の合計にも上限がある：rules.js の customFlawLimit()）
export const MAX_MSG_CHARS = 20000;              // WebSocket で受け取る1通の長さ（文字数）。超えたら 4009 で閉じる
export const KICK_BAN_MAX = 20;                  // 1部屋で覚えておく「外した人の合言葉」の数（古いものから忘れる）

// --- 遊び方（rules.js / phases.js / handlers.js） ---
export const DEFAULT_SETTINGS = { rule: "normal", joker: false, selectSec: 90, voteSec: 45, rounds: 3 };
export const RULE_CHOICES = ["normal", "blackjack"]; // normal = N長1短、blackjack = N長2短（2枚目の短所を伏せる）
export const SELECT_SEC_CHOICES = [60, 90, 120]; // 長所を選ぶ時間（ホストが選べる値）
export const HAND_SIZE = 10;                     // 配る手札の枚数
export const HAND_SIZE_JOKER = 9;                // JOKER ありのときの手札（＋JOKER 1枚）
export const CUSTOM_SEC = 60;                    // 自作カードを入れる時間（秒）。全員が出し終えたら待たずに次へ進む（phases.js の advanceIfReady）
export const TALLY_SEC = 12;                     // 開票を見せてから自動で次へ進むまで（秒）
// 演出の長さ（秒）。演出のあいだは締め切りの時計を進めない（その分を締め切りに足す。phases.js の setupRound・startVote）。
// 画面（site/public/js/session.js）は state の cutinMs で同じ値を受け取って、その長さで出す
export const THEME_CUTIN_SEC = 5;                // テーマのカットイン（第1回戦の始めだけ）
export const ROUND_CUTIN_SEC = 5;                // 回戦のカットイン（毎回の始め）
export const REVEAL_SEC = 5;                     // N長2短：全員の提出後に、伏せた短所②をめくる演出（投票の始め）

// --- 時間（ミリ秒）。room.js・matchmaker.js が timingFrom(env) で読む ---
// selectMs・voteMs が null のときは、部屋の設定（selectSec・voteSec）の秒数を使う。
export const TIMING = Object.freeze({
  customMs: CUSTOM_SEC * 1000,     // 自作カードの段階の締め切り
  selectMs: null,                  // 長所を選ぶ段階の締め切り（null = 設定の selectSec）
  voteMs: null,                    // 投票の段階の締め切り（null = 設定の voteSec）
  tallyMs: TALLY_SEC * 1000,       // 開票を見せる時間
  themeCutinMs: THEME_CUTIN_SEC * 1000,  // テーマのカットイン（第1回戦の長所を選ぶ締め切りに足す）
  roundCutinMs: ROUND_CUTIN_SEC * 1000,  // 回戦のカットイン（毎回の長所を選ぶ締め切りに足す）
  revealMs: REVEAL_SEC * 1000,           // N長2短の短所②をめくる演出（投票の締め切りに足す）
  graceMs: 20 * 1000,              // 切断した人を「つながっている人」として待つ時間（docs/PROTOCOL.md「切断の猶予」）
  hostGraceMs: 30 * 1000,          // ホストが切断してから、ほかの人へ引き継ぐまで
  helloTimeoutMs: 10 * 1000,       // つないでからこの時間内に hello が来なければ 4408 で閉じる
  idleCloseMs: 20 * 60 * 1000,     // 誰もつながっていない部屋は、最後の人が切断してからこの時間で保存ごと消す
  pairWaitMs: 12 * 1000,           // ランダムマッチ：2人以上そろってから開始までの待ち
  soloWaitMs: 20 * 1000,           // ランダムマッチ：1人のときに CPU を足して開始するまでの待ち
  draftFlushMs: 2 * 1000,          // 下書き（draft）をまとめて保存するまでの待ち
  retryMs: 5 * 1000                // 例外で処理を戻したあと、アラームでやり直すまでの最初の待ち（失敗が続くと倍にしていく）
});

// 試験用の設定（core/wrangler.test.jsonc の vars.TEST_TIMING に JSON で書く）があれば、その値で上書きする。
// 本番の設定（wrangler.jsonc）には TEST_TIMING が無いので、常に上の値になる。
export function timingFrom(env) {
  const raw = env && typeof env.TEST_TIMING === "string" ? env.TEST_TIMING : "";
  if (!raw) return TIMING;
  let o;
  try { o = JSON.parse(raw); } catch (e) { return TIMING; }
  const t = { ...TIMING };
  for (const k of Object.keys(TIMING)) {
    if (o && Object.hasOwn(o, k) && Number.isFinite(o[k]) && o[k] > 0) t[k] = o[k];
  }
  return Object.freeze(t);
}

// --- ランダムマッチ（matchmaker.js） ---
export const MIN_TOTAL = 3;                      // CPU を足して最低この人数にそろえる

// --- 部屋コード・ID（codes.js / rooms.js） ---
export const ROOM_CODE_LEN = 5;                  // 部屋コードの文字数
export const ROOM_CODE_RETRIES = 5;              // 部屋コードがほかの部屋と重なったときに作り直す回数
export const ID_LEN = 8;                         // 参加者 ID の英数字の文字数（先頭の p / c を除く）

// --- 回数の制限 ---
// WebSocket のメッセージ（room.js / matchmaker.js。参加者ごと。hello の前は接続ごと）。超えたら 4008 で閉じる
export const MSG_PER_SEC = 10;                   // 1秒に受け付ける通数
export const MSG_PER_MIN = 120;                  // 1分に受け付ける通数
export const PRE_HELLO_MAX_MSGS = 5;             // hello の前に受け付ける通数（hello の前のメッセージは読まない）
export const RENAME_PER_MIN = 5;                 // 名前の変更（rename）を1人が1分に受け付ける回数（phases.js。超えたら保存せずエラー文）
// 部屋ごとの保存（room.js。storage.put の回数）。1分にこれを超える分は、その場で保存せず、窓の終わりにアラームでまとめて保存する
export const ROOM_SAVES_PER_MIN = 60;
// IP アドレスごと（index.js / ratelimit.js）。本番は Workers の Rate Limiting バインディング（wrangler.jsonc の ratelimits の RL_*。
// 値は下と同じにしてある）で数え、バインディングが無いときだけ、下の値で Worker の isolate の中で数える（60秒ごとに数え直す）。
// 同じ Wi-Fi（学校・家庭・携帯の CGNAT）の人は同じ IP に見えるので、1人で使う量よりかなり大きくしてある。
export const IP_CREATE_PER_MIN = 10;             // 部屋の作成（1部屋で保存・アラーム・片付けの3行ほど書き込む）
export const IP_MATCH_PER_MIN = 30;              // ランダムマッチへの接続（部屋は最大4人で1つ）
export const IP_JOIN_PER_MIN = 120;              // 部屋の WebSocket への接続と、部屋があるかの問い合わせ（合わせて。つなぎ直しも数える）
export const IP_ADMIN_PER_MIN = 10;              // 運営者用の入口
export const IP_HEALTH_PER_MIN = 120;            // 稼働確認（/api/health。Durable Object は呼ばない）

// --- 共有デッキのコード（deckcode.js） ---
export const DECK_CODE_MAX_LEN = 16000;          // コードの長さ
export const DECK_JSON_MAX_BYTES = 64 * 1024;    // 展開したあとの大きさ（圧縮爆弾よけ）
export const DECK_MAX_ADDED = 200;               // 追加カードの枚数（短所・長所それぞれ）
export const DECK_CARD_MAX_LEN = 40;             // 追加カード1枚の文字数

// --- 受付箱（board.js） ---
export const INBOX_MAX_ITEMS = 500;              // 預かる件数の上限（運営者が消すまで残る）
export const INBOX_PER_IP_PER_HOUR = 5;          // 1つの IP アドレスから1時間に送れる回数（形の違う・大きすぎるものも数える。メモリ上だけの数え方）
export const CONTACT_MESSAGE_MAX_LEN = 2000;     // お問い合わせの本文（文字数）
export const CONTACT_REPLY_MAX_LEN = 200;        // お問い合わせの返信先（文字数）
export const CONTACT_BODY_MAX_BYTES = 16 * 1024; // お問い合わせの要求の本文の大きさ（バイト）。超えたら 413
