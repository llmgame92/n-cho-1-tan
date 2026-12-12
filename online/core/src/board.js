// 受付箱（全体で1つ）。みんなのサーバーへの掲載申し込みと、お問い合わせを預かる。
// 読むのは運営者だけ（ADMIN_TOKEN が設定されているときに限る）。掲載するかは人が決め、servers.json に書く。
import { DurableObject } from "cloudflare:workers";
import { cleanText } from "./game.js";

const APP_ID = "n-cho-1-tan-online";
const MAX_ITEMS = 500;
const PER_IP_PER_HOUR = 5;

export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.hits = new Map(); // IP → 直近の受付時刻（メモリだけ。消えてもよい）
  }

  limited(ip) {
    const now = Date.now();
    const list = (this.hits.get(ip) || []).filter(t => now - t < 3600 * 1000);
    if (list.length >= PER_IP_PER_HOUR) return true;
    list.push(now);
    this.hits.set(ip, list);
    return false;
  }

  async count() {
    const all = await this.ctx.storage.list({ limit: MAX_ITEMS + 1 });
    return all.size;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const ip = request.headers.get("CF-Connecting-IP") || "local";

    if (url.pathname === "/apply" && request.method === "POST") {
      if (this.limited(ip)) return Response.json({ error: "短い時間に送りすぎです。1時間ほどおいてください" }, { status: 429 });
      const body = await request.json().catch(() => ({}));
      if (body.agree !== true) return Response.json({ error: "掲載の条件への同意が必要です" }, { status: 400 });
      let origin;
      try {
        const u = new URL(String(body.url || "").trim());
        if (u.protocol !== "https:") throw new Error("https");
        if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)) throw new Error("private");
        origin = u.origin;
      } catch (e) {
        return Response.json({ error: "https:// で始まる公開 URL を入れてください（家の PC の URL は載せられません）" }, { status: 400 });
      }
      // 本当に N長1短 online が動いているかを確かめる（スパムよけ）
      let health = null;
      try {
        const res = await fetch(origin + "/api/health", { signal: AbortSignal.timeout(6000), redirect: "manual" });
        health = await res.json();
      } catch (e) { /* 下で弾く */ }
      if (!health || health.app !== APP_ID || !health.ok) {
        return Response.json({ error: "そのサーバーで N長1短 online が動いていることを確かめられませんでした" }, { status: 400 });
      }
      if (await this.count() >= MAX_ITEMS) return Response.json({ error: "受付がいっぱいです。時間をおいてください" }, { status: 503 });
      const item = {
        kind: "server",
        url: origin,
        name: cleanText(body.name, 20) || "（名前なし）",
        note: cleanText(body.note, 80),
        version: cleanText(health.version, 12),
        at: new Date().toISOString()
      };
      await this.ctx.storage.put("srv:" + origin, item);
      return Response.json({ ok: true });
    }

    if (url.pathname === "/contact" && request.method === "POST") {
      if (this.limited(ip)) return Response.json({ error: "短い時間に送りすぎです。1時間ほどおいてください" }, { status: 429 });
      const body = await request.json().catch(() => ({}));
      const kinds = { rights: "権利者の方から", bug: "不具合", remove: "サーバー掲載の取り下げ", other: "その他" };
      const message = String(body.message || "").normalize("NFKC").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, 2000);
      if (!message) return Response.json({ error: "内容を入れてください" }, { status: 400 });
      if (await this.count() >= MAX_ITEMS) return Response.json({ error: "受付がいっぱいです。時間をおいてください" }, { status: 503 });
      const item = {
        kind: "contact",
        topic: kinds[body.kind] || kinds.other,
        message,
        reply: String(body.reply || "").normalize("NFKC").trim().slice(0, 200),
        at: new Date().toISOString()
      };
      await this.ctx.storage.put("msg:" + item.at + ":" + crypto.randomUUID().slice(0, 8), item);
      return Response.json({ ok: true });
    }

    if (url.pathname === "/inbox") {
      const all = await this.ctx.storage.list({ limit: MAX_ITEMS });
      return Response.json({ items: Array.from(all, ([key, value]) => ({ key, ...value })) });
    }

    if (url.pathname === "/delete" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      if (typeof body.key === "string") await this.ctx.storage.delete(body.key);
      return Response.json({ ok: true });
    }

    return new Response("not found", { status: 404 });
  }
}
