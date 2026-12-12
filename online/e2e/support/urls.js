// 試験で使うサーバーの場所と、試験専用の値。playwright.config.js と各試験の両方から読む。

export const ONLINE_PORT = Number(process.env.E2E_ONLINE_PORT || 8790);
export const LOCAL_PORT = Number(process.env.E2E_LOCAL_PORT || 8791);

// localhost は環境によって ::1 に向くので、サーバーと同じ 127.0.0.1 にそろえる
export const ONLINE_URL = `http://127.0.0.1:${ONLINE_PORT}`;
export const LOCAL_URL = `http://127.0.0.1:${LOCAL_PORT}`;

// 通信してよい相手（これ以外への通信は見張り役が止めて、試験を失敗にする）
export const LOCAL_HOSTS = [
  `127.0.0.1:${ONLINE_PORT}`, `localhost:${ONLINE_PORT}`,
  `127.0.0.1:${LOCAL_PORT}`, `localhost:${LOCAL_PORT}`
];

// 手元の試験用サーバーだけで使う受付箱の合言葉（本番の値ではない。wrangler dev の --var で渡す）
export const E2E_ADMIN_TOKEN = process.env.E2E_ADMIN_TOKEN || "e2e-local-only-token";

// 公開中のサイトのホスト名（ここへは通信しない。PR バナーの試験で、手元の画面をこの名前で見せるときだけ使う）
export const OFFICIAL_ONLINE_HOST = "n-cho-1-tan-online.pages.dev";
export const OFFICIAL_LOCAL_ORIGIN = "https://n-cho-1-tan.pages.dev";
