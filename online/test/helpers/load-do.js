// 単体試験の道具：Durable Object のファイル（room.js・matchmaker.js）を node で読み込む。
// "cloudflare:workers" の import の1行だけを小さな代わりに差し替え、ほかの import は core/src の実物を使う。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../core/src");

export async function loadDO(file) {
  const source = fs.readFileSync(path.join(SRC, file), "utf8")
    .replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }")
    .replaceAll('from "./', 'from "' + pathToFileURL(SRC).href + "/");
  globalThis.WebSocketRequestResponsePair ??= class {};
  return import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
}

// WebSocket の代わり：送ったもの・閉じた番号を覚える
export function fakeSocket(attachment) {
  return {
    a: attachment, readyState: 1, sent: [], closedWith: null,
    deserializeAttachment() { return this.a; },
    serializeAttachment(a) { this.a = a; },
    send(s) { this.sent.push(JSON.parse(s)); },
    close(code) { if (this.closedWith === null) this.closedWith = code; this.readyState = 3; }
  };
}
