// 合言葉まわりの小道具。
//   bearerMatches()：運営者用の入口の Authorization ヘッダを確かめる。両方を SHA-256 にしてそろえた長さで、
//                    かかる時間が中身によらない比べ方（crypto.subtle.timingSafeEqual）で比べる。
//   sha256Hex()   ：ホストが外した人の合言葉を、そのままではなく SHA-256 で覚えておくため（phases.js の banToken()）。
const enc = new TextEncoder();

async function sha256(s) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

export async function sha256Hex(s) {
  return Array.from(await sha256(String(s)), b => b.toString(16).padStart(2, "0")).join("");
}

function sameBytes(a, b) {
  if (crypto.subtle && typeof crypto.subtle.timingSafeEqual === "function") return crypto.subtle.timingSafeEqual(a, b);
  // Workers 以外（node の単体テスト）向け：長さが同じ（どちらも32バイト）なので、全バイトを最後まで比べる
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a[i] ^ b[i];
  return d === 0;
}

// header：届いた Authorization ヘッダ（無ければ null）。secret：ADMIN_TOKEN。secret が空なら常に false。
export async function bearerMatches(header, secret) {
  if (typeof secret !== "string" || !secret) return false;
  const [a, b] = await Promise.all([sha256(typeof header === "string" ? header : ""), sha256("Bearer " + secret)]);
  return sameBytes(a, b);
}
