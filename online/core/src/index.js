// 入口。/api/* だけを受け持つ（画面は Pages の静的配信）。
import { newRoomCode, isRoomCode } from "./codes.js";
export { GameRoom } from "./room.js";
export { Matchmaker } from "./matchmaker.js";
export { Board } from "./board.js";
import { VERSION } from "./game.js";

const APP_ID = "n-cho-1-tan-online";

// 画面と同じ場所（自分で立てた場合も含む）と手元の確認用だけを受け付ける
function originOk(request, url) {
  const o = request.headers.get("Origin");
  if (!o) return true; // 同じ場所からの通常の取得
  try {
    const h = new URL(o);
    return h.host === url.host || /^(localhost|127\.0\.0\.1)$/.test(h.hostname);
  } catch (e) {
    return false;
  }
}

// Durable Objects の無料枠を超えると呼び出しが例外になる。その場合は 503 で「混雑」を返す。
const busy = () => Response.json({ ok: false, error: "capacity" }, { status: 503 });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return new Response("not found", { status: 404 });

    // 稼働確認：ほかのサーバーの「みんなのサーバー」一覧からも確かめられるよう、どこからでも読める。
    // 返すのは稼働の有無と版だけ。
    if (url.pathname === "/api/health") {
      const headers = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };
      try {
        const res = await env.MATCH.get(env.MATCH.idFromName("global")).fetch("https://match/health");
        if (!res.ok) throw new Error("busy");
        return Response.json({ ok: true, app: APP_ID, version: VERSION }, { headers });
      } catch (e) {
        return Response.json({ ok: false, app: APP_ID, version: VERSION, error: "capacity" }, { status: 503, headers });
      }
    }

    if (!originOk(request, url)) return new Response("forbidden", { status: 403 });

    // 受付箱：掲載の申し込み・お問い合わせ（運営者が読む）
    if (url.pathname === "/api/servers/apply" || url.pathname === "/api/contact") {
      if (request.method !== "POST") return new Response("method", { status: 405 });
      const inner = url.pathname === "/api/contact" ? "https://board/contact" : "https://board/apply";
      try { return await env.BOARD.get(env.BOARD.idFromName("global")).fetch(new Request(inner, request)); } catch (e) { return busy(); }
    }
    if (url.pathname === "/api/admin/inbox" || url.pathname === "/api/admin/delete") {
      const token = env.ADMIN_TOKEN;
      if (!token || request.headers.get("Authorization") !== "Bearer " + token) return new Response("forbidden", { status: 403 });
      const inner = url.pathname.endsWith("inbox") ? "https://board/inbox" : "https://board/delete";
      try { return await env.BOARD.get(env.BOARD.idFromName("global")).fetch(new Request(inner, request)); } catch (e) { return busy(); }
    }

    if (url.pathname === "/api/match") {
      try { return await env.MATCH.get(env.MATCH.idFromName("global")).fetch(request); } catch (e) { return busy(); }
    }

    if (url.pathname === "/api/rooms" && request.method === "POST") {
      for (let i = 0; i < 5; i++) {
        const code = newRoomCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        let res;
        try { res = await stub.fetch("https://room/init", { method: "POST", body: JSON.stringify({ code, mode: "room" }) }); } catch (e) { return busy(); }
        if (res.ok) return Response.json({ code });
      }
      return Response.json({ error: "部屋を作れませんでした" }, { status: 503 });
    }

    const m = url.pathname.match(/^\/api\/rooms\/([^/]+)(\/ws)?$/);
    if (m) {
      const code = m[1].toUpperCase();
      if (!isRoomCode(code)) return Response.json({ error: "コードの形が違います" }, { status: 400 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      if (m[2]) {
        const inner = new URL("https://room/ws");
        inner.search = url.search;
        try { return await stub.fetch(new Request(inner, request)); } catch (e) { return busy(); }
      }
      try { return await stub.fetch("https://room/info"); } catch (e) { return busy(); }
    }
    return new Response("not found", { status: 404 });
  }
};
