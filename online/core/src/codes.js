// 部屋コード（ROOM_CODE_LEN 文字）と参加者 ID（p / c ＋英数字 ID_LEN 文字）を作る・形を確かめる。
// どちらも crypto.getRandomValues で作る。剰余で文字を選ぶと前の方の文字が出やすくなるので、
// 文字の種類の倍数に収まらない乱数（256 を割り切れない端数）は捨てて引き直す。
// 部屋コードには読み間違えやすい文字（0/O, 1/I/L）を使わない。形の確認も同じ文字の一覧から作る。
import { ROOM_CODE_LEN, ID_LEN } from "./limits.js";

export const ROOM_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const ROOM_RE = new RegExp("^[" + ROOM_ALPHABET + "]{" + ROOM_CODE_LEN + "}$");

// alphabet の文字を偏りなく len 文字選ぶ
export function randomString(alphabet, len) {
  const n = alphabet.length;
  const limit = 256 - (256 % n); // これ以上の値は捨てる（n で割った余りが偏らないように）
  let out = "";
  while (out.length < len) {
    for (const b of crypto.getRandomValues(new Uint8Array(len * 2))) {
      if (b < limit) out += alphabet[b % n];
      if (out.length === len) break;
    }
  }
  return out;
}

export function newRoomCode() {
  return randomString(ROOM_ALPHABET, ROOM_CODE_LEN);
}

export function isRoomCode(s) {
  return typeof s === "string" && ROOM_RE.test(s);
}

// 参加者 ID：人は p、CPU は c で始まる。画面の onclick に入るので、英小文字と数字だけにする
export function randomId(prefix) {
  return prefix + randomString(ID_ALPHABET, ID_LEN);
}
