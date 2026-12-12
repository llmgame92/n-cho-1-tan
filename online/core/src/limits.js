// 入力の上限・時間の上限をまとめたもの。数値を変えると遊び方やプロトコルの受け付け範囲が変わる。
// どこで使っているかは各定数のコメントを参照。

// --- 部屋（room.js / game.js） ---
export const MAX_PLAYERS = 4;                    // 1部屋の人数（CPU を含む）
export const NAME_MAX_LEN = 12;                  // 名前の文字数
export const CARD_MAX_LEN = 30;                  // 自作カード・JOKER の文の文字数
export const CUSTOM_MAX = 3;                     // 1人が入れられる自作カードの枚数
export const MAX_MSG_CHARS = 20000;              // WebSocket で受け取る1通の長さ（文字数）。超えたものは読まずに捨てる
export const IDLE_CLOSE_MS = 20 * 60 * 1000;     // 誰もつながっていない部屋は、最後の操作からこの時間で保存ごと消す

// --- 共有デッキのコード（deckcode.js） ---
export const DECK_CODE_MAX_LEN = 16000;          // コードの長さ
export const DECK_JSON_MAX_BYTES = 64 * 1024;    // 展開したあとの大きさ（圧縮爆弾よけ）
export const DECK_MAX_ADDED = 200;               // 追加カードの枚数（短所・長所それぞれ）
export const DECK_CARD_MAX_LEN = 40;             // 追加カード1枚の文字数

// --- 受付箱（board.js） ---
export const INBOX_MAX_ITEMS = 500;              // 預かる件数の上限（運営者が消すまで残る）
export const INBOX_PER_IP_PER_HOUR = 5;          // 1つの IP アドレスから1時間に受け付ける件数（メモリ上だけの数え方）
export const CONTACT_MESSAGE_MAX_LEN = 2000;     // お問い合わせの本文
export const CONTACT_REPLY_MAX_LEN = 200;        // お問い合わせの返信先
export const SERVER_NAME_MAX_LEN = 20;           // 掲載申し込みのサーバー名
export const SERVER_NOTE_MAX_LEN = 80;           // 掲載申し込みのひとこと
export const SERVER_HEALTH_TIMEOUT_MS = 6000;    // 掲載申し込みで相手の /api/health を確かめるときの待ち時間
