// IP アドレスごとの回数の制限（index.js から使う）。
//   ・Workers の Rate Limiting バインディング（wrangler.jsonc の ratelimits：RL_CREATE / RL_MATCH / RL_JOIN / RL_ADMIN / RL_HEALTH）があれば、それで数える。
//     Cloudflare の拠点ごとの、おおよその数え方（拠点をまたいだ合計ではなく、少し超えて通ることもある）。
//   ・バインディングが無い設定（古い設定で自分で立てた場合など）では、この Worker の isolate の中だけで数える。
//     isolate ごとの数え方なので、isolate が入れ替わると数え直しになり、複数の isolate があればその数だけ多く通る。
//   ・バインディングの呼び出し自体が失敗したときは、遊べなくならないように通す（console.error に出す）。
// 鍵は CF-Connecting-IP。IP アドレスは保存しない（バインディングの数え方は Cloudflare の中、isolate の数え方はメモリだけ）。
import { IP_CREATE_PER_MIN, IP_MATCH_PER_MIN, IP_JOIN_PER_MIN, IP_ADMIN_PER_MIN, IP_HEALTH_PER_MIN } from "./limits.js";

export const BUCKETS = Object.freeze({
  create: { binding: "RL_CREATE", perMin: IP_CREATE_PER_MIN }, // 部屋の作成
  match: { binding: "RL_MATCH", perMin: IP_MATCH_PER_MIN },    // ランダムマッチへの接続
  join: { binding: "RL_JOIN", perMin: IP_JOIN_PER_MIN },       // 部屋の WebSocket・部屋があるかの問い合わせ
  admin: { binding: "RL_ADMIN", perMin: IP_ADMIN_PER_MIN },    // 運営者用の入口
  health: { binding: "RL_HEALTH", perMin: IP_HEALTH_PER_MIN }  // 稼働確認
});

const local = new Map(); // "bucket:ip" → { at: 数え始めた時刻, n: 回数 }
const LOCAL_MAX_KEYS = 5000;

// isolate の中の数え方（60秒ごとに数え直す）。通してよければ true。
export function allowLocal(store, key, perMin, now) {
  if (store.size > LOCAL_MAX_KEYS) {
    for (const [k, v] of store) if (now - v.at >= 60000) store.delete(k);
    if (store.size > LOCAL_MAX_KEYS) store.clear();
  }
  let r = store.get(key);
  if (!r || now - r.at >= 60000) { r = { at: now, n: 0 }; store.set(key, r); }
  r.n += 1;
  return r.n <= perMin;
}

export async function allow(env, bucket, ip) {
  const b = BUCKETS[bucket];
  const rl = env && env[b.binding];
  if (rl && typeof rl.limit === "function") {
    try {
      const { success } = await rl.limit({ key: ip });
      return success;
    } catch (e) {
      console.error("ratelimit: " + b.binding + " の呼び出しに失敗したので通します", e);
      return true;
    }
  }
  return allowLocal(local, bucket + ":" + ip, b.perMin, Date.now());
}
