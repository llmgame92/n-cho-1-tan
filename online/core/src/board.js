// 受付箱（Durable Object「Board」。全体で1つ）。お問い合わせを預かる。
// 読むのは運営者だけ（ADMIN_TOKEN の確認は index.js）。
// 保存するもの：お問い合わせ（キー msg:<時刻>:<乱数>）。運営者が消すまで残る。最大 INBOX_MAX_ITEMS 件。
// IP アドレスは保存しない（回数制限のためにメモリ上で1時間だけ数える。Durable Object が眠ると数え直しになる）。
import { DurableObject } from "cloudflare:workers";
import {
  INBOX_MAX_ITEMS as MAX_ITEMS, INBOX_PER_IP_PER_HOUR as PER_IP_PER_HOUR,
  CONTACT_MESSAGE_MAX_LEN, CONTACT_REPLY_MAX_LEN
} from "./limits.js";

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

    if (url.pathname === "/contact" && request.method === "POST") {
      if (this.limited(ip)) return Response.json({ error: "短い時間に送りすぎです。1時間ほどおいてください" }, { status: 429 });
      const body = await request.json().catch(() => ({}));
      const kinds = { rights: "権利者の方から", bug: "不具合", other: "その他" };
      const message = String(body.message || "").normalize("NFKC").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, CONTACT_MESSAGE_MAX_LEN);
      if (!message) return Response.json({ error: "内容を入れてください" }, { status: 400 });
      if (await this.count() >= MAX_ITEMS) return Response.json({ error: "受付がいっぱいです。時間をおいてください" }, { status: 503 });
      const item = {
        kind: "contact",
        topic: kinds[body.kind] || kinds.other,
        message,
        reply: String(body.reply || "").normalize("NFKC").trim().slice(0, CONTACT_REPLY_MAX_LEN),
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
