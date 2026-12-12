// 部屋コード（5文字）。crypto.getRandomValues で作る。読み間違えやすい文字（0/O, 1/I/L）は使わない。
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(bytes, b => ALPHABET[b % ALPHABET.length]).join("");
}
export function isRoomCode(s) {
  return typeof s === "string" && /^[A-HJ-NP-Z2-9]{5}$/.test(s);
}
