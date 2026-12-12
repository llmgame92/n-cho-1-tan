// N長1短 online の画面: 定数（版・リンク先・公式サーバーかどうか）。ほかのファイルを import しない。
// 版の表記・公式サーバーのホスト名はここだけに書く（doc.js も ここから読む）。

export const APP_VERSION = "v0.0.1";
export const OFFLINE_URL = "https://n-cho-1-tan.pages.dev/";
export const SELFHOST_URL = "selfhost.html";
export const TERMS_URL = "terms.html";
export const CREDIT_URL = "https://www.youtube.com/watch?v=XOJwDgUwL_M";
export const OFFICIAL_HOST = "n-cho-1-tan-online.pages.dev";
export const OFFICIAL_URL = "https://" + OFFICIAL_HOST + "/";
// 公式サーバーか（自分で立てたサーバーではバナーを出さず、有志のサーバーである旨を出す）
export const IS_OFFICIAL = location.hostname === OFFICIAL_HOST || location.hostname.endsWith("." + OFFICIAL_HOST);
