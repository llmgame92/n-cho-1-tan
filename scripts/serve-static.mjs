#!/usr/bin/env node
// 手元の確認用の小さな静的サーバー。Cloudflare Pages と同じように、配るフォルダの _headers に書いた応答ヘッダを付ける
// （python3 -m http.server はヘッダを付けないので、CSP を付けた状態で遊んで確かめるときに使う）。
//
//   node scripts/serve-static.mjs [フォルダ] [ポート]      例：node scripts/serve-static.mjs local/public 8800
//
// 127.0.0.1 だけで待ち受け、GET と HEAD だけに答える。フォルダの外のファイルは返さない。依存なし（Node.js 18 以上）。
// _headers は「/パス（* を使える）」の行と、その下の字下げした「名前: 値」の行の組を読む（Cloudflare Pages の書き方のうち、
// このリポジトリで使う範囲だけ）。合う組がいくつあっても、すべての行を付ける。
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] || "local/public");
const port = Number(process.argv[3] || 8800);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8", ".webmanifest": "application/manifest+json"
};

function readHeaderRules() {
  const file = path.join(root, "_headers");
  if (!fs.existsSync(file)) return [];
  const rules = [];
  let cur = null;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      const pattern = line.trim();
      const re = new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
      cur = { re, headers: [] };
      rules.push(cur);
    } else if (cur) {
      const i = line.indexOf(":");
      if (i > 0) cur.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
    }
  }
  return rules;
}

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, { Allow: "GET, HEAD" }); res.end(); return; }
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname); } catch (e) { res.writeHead(400); res.end(); return; }
  let file = path.join(root, pathname);
  if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  let status = 200;
  if (!fs.existsSync(file) || path.basename(file) === "_headers") {
    // Cloudflare Pages と同じく、404.html があればそれを 404 で返す（無ければ文字だけ）
    const notFound = path.join(root, "404.html");
    if (!fs.existsSync(notFound)) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("404"); return; }
    file = notFound;
    status = 404;
  }
  const headers = { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" };
  for (const rule of readHeaderRules()) {   // 毎回読み直す（_headers を直したらすぐ効く）
    if (rule.re.test(pathname)) for (const [k, v] of rule.headers) headers[k] = headers[k] && k.toLowerCase() !== "content-type" ? headers[k] + ", " + v : v;
  }
  res.writeHead(status, headers);
  if (req.method === "HEAD") { res.end(); return; }
  fs.createReadStream(file).pipe(res);
});
server.listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/ で ${root} を配っています（_headers を付ける。Ctrl + C で止まる）`));
