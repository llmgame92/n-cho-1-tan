// 例外の見分け：Cloudflare の無料枠・容量を超えたことによる失敗（→ 503 capacity）か、それ以外（コードの不具合など → 500 internal）か。
// 無料枠を超えたときの例外の文面は公式に固定されていないので、Durable Objects の例外の印（overloaded）と、
// 無料枠・容量に特有の文面だけで判断する（"exceeded" のような一般的な語は使わない。
// "Maximum call stack size exceeded" の RangeError を混雑と案内していた）。
// JavaScript の不具合の例外（RangeError・TypeError・ReferenceError・SyntaxError）は、文面によらず internal。
// 見分けられなかったものは internal として扱う（画面は 500 を「混雑」と案内しない：docs/PROTOCOL.md）。
const CAPACITY_RE = /free tier|exceeded allowed|\bquota\b|is overloaded|too many requests queued|sqlite_full|database or disk is full|storage limit/i;
const BUG_ERRORS = [RangeError, TypeError, ReferenceError, SyntaxError];

export function isCapacityError(e) {
  if (!e) return false;
  if (e.overloaded === true) return true;
  if (BUG_ERRORS.some(C => e instanceof C)) return false;
  return CAPACITY_RE.test(String(e.message || e));
}

export function errorResponse(e) {
  return isCapacityError(e)
    ? Response.json({ ok: false, error: "capacity" }, { status: 503 })
    : Response.json({ ok: false, error: "internal" }, { status: 500 });
}
