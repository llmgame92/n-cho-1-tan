// 例外の見分け：Cloudflare の無料枠・容量を超えたことによる失敗（→ 503 capacity）か、それ以外（コードの不具合など → 500 internal）か。
// 無料枠を超えたときの例外の文面は公式に固定されていないので、文面と Durable Objects の例外の印（overloaded）で判断する。
// 見分けられなかったものは internal として扱う（画面は 500 を「混雑」と案内しない：docs/PROTOCOL.md）。
const CAPACITY_RE = /free tier|exceeded|quota|overloaded|too many requests|sqlite_full|disk is full|storage limit/i;

export function isCapacityError(e) {
  if (!e) return false;
  if (e.overloaded === true) return true;
  return CAPACITY_RE.test(String(e.message || e));
}

export function errorResponse(e) {
  return isCapacityError(e)
    ? Response.json({ ok: false, error: "capacity" }, { status: 503 })
    : Response.json({ ok: false, error: "internal" }, { status: 500 });
}
