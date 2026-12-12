// 共有デッキのコードの上限。online/core/src/limits.js（上限の正本）から scripts/sync-shared.mjs が作る生成物なので、
// ここは直さない（limits.js を直して `node scripts/sync-shared.mjs` を実行する）。
export const DECK_CODE_MAX_LEN = 16000;
export const DECK_JSON_MAX_BYTES = 65536;
export const DECK_MAX_ADDED = 200;
export const DECK_CARD_MAX_LEN = 40;
