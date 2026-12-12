// N長1短 online の画面: 定数（版・リンク先・公式サーバーかどうか）。ほかのファイルを import しない。
// 版の表記・公式サーバーのホスト名はここだけに書く（doc.js も ここから読む）。

export const APP_VERSION = "v0.0.1";
export const OFFLINE_URL = "https://n-cho-1-tan.pages.dev/";
export const SELFHOST_URL = "selfhost.html";
export const TERMS_URL = "terms.html";
export const CREDIT_URL = "https://www.youtube.com/watch?v=XOJwDgUwL_M";
export const OFFICIAL_HOST = "n-cho-1-tan-online.pages.dev";
export const OFFICIAL_URL = "https://" + OFFICIAL_HOST + "/";
// PR バナーを出すか。仕組み（banner.js）は残したまま、いまは表示しない（出すときは true にする。公式サーバーだけに出る）
export const BANNER_ENABLED = false;
// 公式サーバーか（自分で立てたサーバーではバナーを出さず、有志のサーバーである旨を出す）
export const IS_OFFICIAL = location.hostname === OFFICIAL_HOST || location.hostname.endsWith("." + OFFICIAL_HOST);

// 部屋コード：サーバーが作るのと同じ31文字（読み間違えやすい 0・O・1・I・L は使わない。core/src/codes.js の ALPHABET）
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LEN = 5;
export function isRoomCode(s) {
  return typeof s === "string" && s.length === ROOM_CODE_LEN && Array.from(s).every(ch => ROOM_CODE_ALPHABET.includes(ch));
}
// 入力をコードの形に寄せる（小文字→大文字、空白・記号を除く）。使えない文字は残し、判定は isRoomCode() で行う。
export function normalizeCode(raw) { return String(raw == null ? "" : raw).toUpperCase().replace(/[^A-Z0-9]/g, ""); }
// コードに使わない文字（重なりなし・入力の順）
export function badCodeChars(code) { return Array.from(new Set(Array.from(code).filter(ch => !ROOM_CODE_ALPHABET.includes(ch)))); }
