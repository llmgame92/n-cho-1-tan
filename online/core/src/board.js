// 受付箱（Durable Object「Board」。全体で1つ）。お問い合わせを預かる。
// 読むのは運営者だけ（ADMIN_TOKEN の確認と回数の制限は index.js）。
// 保存するもの：お問い合わせ（キー msg:<時刻>:<乱数>）。運営者が消すまで残る。最大 INBOX_MAX_ITEMS 件。
// IP アドレスは保存しない（回数制限のためにメモリ上で1時間だけ数える。Durable Object が眠ると数え直しになる）。
//
// 入力の確かめ方（/contact）
//   ・要求の本文は CONTACT_BODY_MAX_BYTES まで（Content-Length と、実際に読んだ大きさの両方。超えたら 413）
//   ・JSON のオブジェクトでなければ 400。種類（kind）は決まった3つ以外は「その他」（Object.hasOwn で確かめる）
//   ・本文と返信先は contact.js の cleanContact()（NFKC・制御文字と見えない文字の削除・文字数の上限。本文だけ改行を残す）
import { DurableObject } from "cloudflare:workers";
import {
  INBOX_MAX_ITEMS as MAX_ITEMS, INBOX_PER_IP_PER_HOUR as PER_IP_PER_HOUR,
  CONTACT_MESSAGE_MAX_LEN, CONTACT_REPLY_MAX_LEN, CONTACT_BODY_MAX_BYTES
} from "./limits.js";
import { cleanContact, readCapped } from "./contact.js";

const HOUR = 3600 * 1000;
const KINDS = { rights: "権利者の方から", bug: "不具合", other: "その他" };
const PREFIX = "msg:";

export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.hits = new Map(); // IP → 直近1時間の受付時刻（メモリだけ。消えてもよい）
    this.lastSweep = 0;
    this.count = null;     // 預かっている件数（初めに1回だけ数え、あとは足し引きする）
  }

  // 1時間を過ぎた記録を捨てる（10分に1回）
  sweep(now) {
    if (now - this.lastSweep < 10 * 60 * 1000) return;
    this.lastSweep = now;
    for (const [ip, list] of this.hits) {
      const recent = list.filter(t => now - t < HOUR);
      if (recent.length) this.hits.set(ip, recent); else this.hits.delete(ip);
    }
  }

  limited(ip) {
    const now = Date.now();
    this.sweep(now);
    const list = (this.hits.get(ip) || []).filter(t => now - t < HOUR);
    if (list.length >= PER_IP_PER_HOUR) { this.hits.set(ip, list); return true; }
    list.push(now);
    this.hits.set(ip, list);
    return false;
  }

  async itemCount() {
    if (this.count === null) {
      const keys = await this.ctx.storage.list({ prefix: PREFIX, limit: MAX_ITEMS + 1 });
      this.count = keys.size;
    }
    return this.count;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const ip = request.headers.get("CF-Connecting-IP") || "local";

    if (url.pathname === "/contact" && request.method === "POST") {
      if (this.limited(ip)) return Response.json({ error: "短い時間に送りすぎです。1時間ほどおいてください" }, { status: 429 });
      const text = await readCapped(request, CONTACT_BODY_MAX_BYTES);
      if (text === null) return Response.json({ error: "内容が長すぎます" }, { status: 413 });
      let body = null;
      try { body = JSON.parse(text); } catch (e) { /* 下で 400 */ }
      if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "送る内容の形が違います" }, { status: 400 });
      const message = cleanContact(body.message, CONTACT_MESSAGE_MAX_LEN, true);
      if (!message) return Response.json({ error: "内容を入れてください" }, { status: 400 });
      if (await this.itemCount() >= MAX_ITEMS) return Response.json({ error: "受付がいっぱいです。時間をおいてください" }, { status: 503 });
      const item = {
        kind: "contact",
        topic: typeof body.kind === "string" && Object.hasOwn(KINDS, body.kind) ? KINDS[body.kind] : KINDS.other,
        message,
        reply: cleanContact(body.reply, CONTACT_REPLY_MAX_LEN, false),
        at: new Date().toISOString()
      };
      await this.ctx.storage.put(PREFIX + item.at + ":" + crypto.randomUUID().slice(0, 8), item);
      this.count += 1;
      return Response.json({ ok: true });
    }

    if (url.pathname === "/inbox" && request.method === "GET") {
      const all = await this.ctx.storage.list({ prefix: PREFIX, limit: MAX_ITEMS });
      return Response.json({ items: Array.from(all, ([key, value]) => ({ key, ...value })) });
    }

    if (url.pathname === "/delete" && request.method === "POST") {
      const text = await readCapped(request, 1024);
      let body = null;
      try { body = JSON.parse(text || ""); } catch (e) { /* 下で 400 */ }
      if (!body || typeof body !== "object" || typeof body.key !== "string" || !body.key.startsWith(PREFIX)) {
        return Response.json({ error: "key が違います" }, { status: 400 });
      }
      const existed = await this.ctx.storage.delete(body.key);
      if (existed && this.count !== null) this.count = Math.max(0, this.count - 1);
      return Response.json({ ok: true, deleted: !!existed });
    }

    return new Response("not found", { status: 404 });
  }
}
