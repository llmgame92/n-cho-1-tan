// 入口（Worker の fetch）。/api/* だけを受け持つ（画面は Pages の静的配信。手元の npm run dev では assets から配る）。
// 取り決めは docs/PROTOCOL.md。
//
// エンドポイント（下の ROUTES の表）と、どこで何を確かめているか
//   GET  /api/health            稼働確認。どこからでも読める（CORS *）。Origin の確認より前に返す。返すのは ok・app・version だけ。
//                               Durable Object は呼ばない（無料枠の Durable Objects の要求を使わない。停止モードは env だけで分かる）。
//                               IP ごとの回数制限（health。超えたら 429 rate）
//   ---- ここから下は originOk()：Origin ヘッダが無いか、同じホストのときだけ通す（ほかは 403）。----
//   ---- 手元の確認用の設定（wrangler.dev.jsonc・wrangler.test.jsonc の DEV_ALLOW_LOCALHOST=1）に限り localhost・127.0.0.1 も通す ----
//   POST /api/contact           お問い合わせ → board.js（IP ごとの回数制限・本文の大きさ・入力の検証）
//   GET  /api/admin/inbox       受付箱を読む（運営者用）。IP ごとの回数制限 → Authorization: Bearer <ADMIN_TOKEN> が一致しないと 403
//   POST /api/admin/delete      受付箱から1件消す（運営者用）。同上
//                               ADMIN_TOKEN は wrangler secret（手元は .dev.vars）で渡し、リポジトリには無い。未設定なら常に 403
//                               比べ方は auth.js（SHA-256 にしてから、かかる時間が中身によらない比べ方）
//   GET  /api/match (WebSocket) ランダムマッチの待ち合わせ → matchmaker.js。IP ごとの回数制限（match）
//   POST /api/rooms             部屋を作る（コードはサーバーが決める。rooms.js）→ room.js /init。IP ごとの回数制限（create）
//   GET  /api/rooms/<コード>      部屋があるか・人数 → room.js /info。IP ごとの回数制限（join）。コードの形は codes.js の isRoomCode（違えば 400）
//   GET  /api/rooms/<コード>/ws   部屋の WebSocket → room.js /ws。同上。合言葉と名前は URL に載せず hello で受け取る
//   それ以外の道 404・決めたメソッド以外 405（Allow ヘッダ付き）
// 停止モード（環境変数 MAINTENANCE が "1"。maintenance.js）では、/api/health も含めて /api/* はすべて 503 {ok:false, error:"maintenance"}。
// IP ごとの回数制限は ratelimit.js（超えたら 429 {ok:false, error:"rate"}）。
// Durable Objects の呼び出しの例外：無料枠・容量を超えたときだけ 503 capacity、それ以外は 500 internal（errors.js）。
import { isRoomCode } from "./codes.js";
import { createRoomObject } from "./rooms.js";
import { allow } from "./ratelimit.js";
import { bearerMatches } from "./auth.js";
import { errorResponse } from "./errors.js";
import { APP_ID, VERSION } from "./appid.js";
import { isMaintenance, maintenanceResponse } from "./maintenance.js";
export { GameRoom } from "./room.js";
export { Matchmaker } from "./matchmaker.js";
export { Board } from "./board.js";

// 画面と同じ場所（自分で立てた場合も含む）だけを受け付ける。手元の確認用の設定では localhost も
export function originOk(request, url, env) {
  const o = request.headers.get("Origin");
  if (!o) return true; // 同じ場所からの通常の取得（ブラウザは別の場所からの WebSocket・POST に必ず Origin を付ける）
  try {
    const h = new URL(o);
    if (h.host === url.host) return true;
    return !!env && env.DEV_ALLOW_LOCALHOST === "1" && /^(localhost|127\.0\.0\.1)$/.test(h.hostname);
  } catch (e) {
    return false;
  }
}

const ip = request => request.headers.get("CF-Connecting-IP") || "local";
const rateLimited = () => Response.json({ ok: false, error: "rate" }, { status: 429 });
const board = env => env.BOARD.get(env.BOARD.idFromName("global"));

async function admin(request, env, inner) {
  if (!(await allow(env, "admin", ip(request)))) return rateLimited();
  if (!(await bearerMatches(request.headers.get("Authorization"), env.ADMIN_TOKEN))) return new Response("forbidden", { status: 403 });
  return board(env).fetch(new Request(inner, request));
}

async function roomFetch(request, env, rawCode, ws) {
  const code = rawCode.toUpperCase();
  if (!isRoomCode(code)) return Response.json({ error: "コードの形が違います" }, { status: 400 });
  if (!(await allow(env, "join", ip(request)))) return rateLimited();
  const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
  // 合言葉と名前は URL に載せず、つないだ後の hello で受け取る（docs/PROTOCOL.md）。クエリは渡さない
  return ws ? stub.fetch(new Request("https://room/ws", request)) : stub.fetch("https://room/info");
}

// 道 → { メソッド → 処理 }。m は道の正規表現に一致した結果
const ROUTES = [
  [/^\/api\/contact$/, {
    POST: (request, env) => board(env).fetch(new Request("https://board/contact", request))
  }],
  [/^\/api\/admin\/inbox$/, {
    GET: (request, env) => admin(request, env, "https://board/inbox")
  }],
  [/^\/api\/admin\/delete$/, {
    POST: (request, env) => admin(request, env, "https://board/delete")
  }],
  [/^\/api\/match$/, {
    GET: async (request, env) => {
      if (!(await allow(env, "match", ip(request)))) return rateLimited();
      return env.MATCH.get(env.MATCH.idFromName("global")).fetch(new Request("https://match/ws", request));
    }
  }],
  [/^\/api\/rooms$/, {
    POST: async (request, env) => {
      if (!(await allow(env, "create", ip(request)))) return rateLimited();
      const r = await createRoomObject(env, { mode: "room" });
      if (r.ok) return Response.json({ code: r.code });
      return r.error === "capacity"
        ? Response.json({ ok: false, error: "capacity" }, { status: 503 })
        : Response.json({ ok: false, error: "internal" }, { status: 500 });
    }
  }],
  [/^\/api\/rooms\/([^/]+)$/, {
    GET: (request, env, m) => roomFetch(request, env, m[1], false)
  }],
  [/^\/api\/rooms\/([^/]+)\/ws$/, {
    GET: (request, env, m) => roomFetch(request, env, m[1], true)
  }]
];

// 稼働確認。Worker が動いていて停止モードでなければ ok（Durable Object の無料枠の上限は、部屋を作る・つなぐときに 503 capacity で分かる）
async function health(request, env) {
  const headers = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };
  if (!(await allow(env, "health", ip(request)))) return Response.json({ ok: false, error: "rate" }, { status: 429, headers });
  return Response.json({ ok: true, app: APP_ID, version: VERSION }, { headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return new Response("not found", { status: 404 });

    if (isMaintenance(env)) {
      return maintenanceResponse(url.pathname === "/api/health" ? { "Access-Control-Allow-Origin": "*" } : null);
    }

    if (url.pathname === "/api/health") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      }
      return health(request, env);
    }

    if (!originOk(request, url, env)) return new Response("forbidden", { status: 403 });

    for (const [re, methods] of ROUTES) {
      const m = url.pathname.match(re);
      if (!m) continue;
      const handler = Object.hasOwn(methods, request.method) ? methods[request.method] : null;
      if (!handler) return new Response("method not allowed", { status: 405, headers: { Allow: Object.keys(methods).join(", ") } });
      try {
        return await handler(request, env, m);
      } catch (e) {
        console.error(request.method + " " + url.pathname + ":", e && e.stack ? e.stack : e);
        return errorResponse(e);
      }
    }
    return new Response("not found", { status: 404 });
  }
};
