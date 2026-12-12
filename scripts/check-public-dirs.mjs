// 公開するフォルダ（Cloudflare に上げるもの）に、上げてはいけないファイルが入っていないかを確かめる。
//   node scripts/check-public-dirs.mjs
// git が管理しているファイルだけを見る。許す拡張子・名前の外のものがあれば、一覧を出して終了コード 1。
// 例：CLAUDE.md・README などの文書、.env・.dev.vars、package.json、ソースマップ、隠しファイル。
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const RULES = [
  { dir: "local/public/", ok: /\.(html|css|js|png|svg|ico|webmanifest|txt)$|(^|\/)_headers$/ },
  { dir: "online/site/public/", ok: /\.(html|css|js|png|svg|ico|webmanifest|txt)$|(^|\/)_headers$/ },
  { dir: "online/site/functions/", ok: /\.js$/ },
];
const NG = /(^|\/)\.|(^|\/)(CLAUDE|AGENTS|README|SECURITY)\b|\.md$|\.map$|(^|\/)package(-lock)?\.json$|\.dev\.vars|\.env/i;

const files = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
const bad = [];
for (const r of RULES) {
  for (const f of files.filter(f => f.startsWith(r.dir))) {
    const rel = f.slice(r.dir.length);
    if (NG.test(rel) || !r.ok.test(rel)) bad.push(f);
  }
}
if (bad.length) {
  console.error("公開するフォルダに、上げてはいけないファイルがあります：\n" + bad.map(f => "  " + f).join("\n"));
  process.exit(1);
}
console.log("OK：公開するフォルダには、許したファイルだけがあります");
