// 公開するフォルダ（Cloudflare に上げるもの）に、上げてはいけないファイルが入っていないかを確かめる。
//   node scripts/check-public-dirs.mjs
// git が管理しているファイルと、ディスク上の実際の中身（git が管理していない・無視しているファイルも。デプロイはディスクから上げる）
// の両方を見る。許す拡張子・名前の外のものがあれば、一覧を出して終了コード 1。
// 生成物として許すのは online/site/public/download/*.zip（scripts/pack.sh が作る配布 zip）だけ。
// 例：CLAUDE.md・README などの文書、.env・.dev.vars、package.json、ソースマップ、隠しファイル。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const RULES = [
  { dir: "local/public/", ok: /\.(html|css|js|png|svg|ico|webmanifest|txt|xml)$|(^|\/)_headers$/ },
  { dir: "online/site/public/", ok: /\.(html|css|js|png|svg|ico|webmanifest|txt|xml)$|(^|\/)_headers$/ },
  { dir: "online/site/functions/", ok: /\.js$/ },
];
const NG = /(^|\/)\.|(^|\/)(CLAUDE|AGENTS|README|SECURITY)\b|\.md$|\.map$|(^|\/)package(-lock)?\.json$|\.dev\.vars|\.env/i;

// 生成物として許すもの（ディスク上だけにあるもの）
const GENERATED = /^online\/site\/public\/download\/[^/]+\.zip$/;

// ディスク上の実際のファイル（隠しファイル・隠しフォルダも含める。シンボリックリンクはたどらずにそのまま数える）
function walk(dir) {
  const out = [];
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = dir + e.name;
    if (e.isDirectory()) out.push(...walk(rel + "/"));
    else out.push(rel);
  }
  return out;
}

const tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
const bad = new Set();
for (const r of RULES) {
  const onDisk = walk(r.dir);
  const files = new Set([...tracked.filter(f => f.startsWith(r.dir)), ...onDisk]);
  for (const f of files) {
    if (!tracked.includes(f) && (GENERATED.test(f) || /(^|\/)\.DS_Store$/.test(f))) continue; // .DS_Store は wrangler pages deploy が上げない
    const rel = f.slice(r.dir.length);
    if (NG.test(rel) || !r.ok.test(rel)) bad.add(f);
  }
}
if (bad.size) {
  console.error("公開するフォルダに、上げてはいけないファイルがあります：\n" + [...bad].sort().map(f => "  " + f).join("\n"));
  process.exit(1);
}
console.log("OK：公開するフォルダには、許したファイルだけがあります（git の管理分とディスク上の中身）");
