// 部屋（Durable Object の GameRoom）を新しく作る。index.js（部屋を立てる）と matchmaker.js（ランダムマッチ）の両方から使う。
// 部屋コードはここで決める。ほかの部屋と重なったら（GameRoom が 409 を返したら）ROOM_CODE_RETRIES 回まで作り直す。
// 戻り値：{ ok: true, code } か { ok: false, error: "capacity" | "internal" }。呼び出し自体の例外はそのまま投げる。
import { newRoomCode } from "./codes.js";
import { ROOM_CODE_RETRIES } from "./limits.js";

// init：{ mode: "room" | "match", players?: [{ name, token }], cpu?: CPU の人数 }
export async function createRoomObject(env, init) {
  for (let i = 0; i < ROOM_CODE_RETRIES; i++) {
    const code = newRoomCode();
    const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
    const res = await stub.fetch("https://room/init", { method: "POST", body: JSON.stringify({ ...init, code }) });
    if (res.ok) return { ok: true, code };
    if (res.status !== 409) {
      const body = await res.json().catch(() => ({}));
      return { ok: false, error: body && body.error === "capacity" ? "capacity" : "internal" };
    }
  }
  console.error("rooms: 部屋コードが " + ROOM_CODE_RETRIES + " 回続けて重なりました");
  return { ok: false, error: "internal" };
}
