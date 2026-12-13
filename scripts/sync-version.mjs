#!/usr/bin/env node
// 版番号を1か所（online/package.json の version）から、画面・サーバー・文書・試験に写す。依存なし。
//   node scripts/sync-version.mjs          … 写す
//   node scripts/sync-version.mjs --check  … 写しが正本と同じかだけを確かめる（違えば終了コード 1。CI で使う）
// 版を上げるときは online/package.json の version を書き換えてから、これを実行する（CHANGELOG.md も書く）。
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const ver = "v" + JSON.parse(readFileSync(join(ROOT, "online/package.json"), "utf8")).version;
if (!/^v\d+\.\d+\.\d+$/.test(ver)) { console.error("online/package.json の version が x.y.z の形ではありません：" + ver); process.exit(1); }

// [ファイル, 版番号の前後の文字で場所を決める正規表現（$1 と $2 の間が版番号）]
const V = "v\\d+\\.\\d+\\.\\d+";
const TARGETS = [
  ["online/site/public/js/config.js", new RegExp(`(APP_VERSION = ")${V}(")`, "g")],
  ["online/core/src/appid.js", new RegExp(`(VERSION = ")${V}(")`, "g")],
  ["online/site/public/selfhost.html", new RegExp(`(n-cho-1-tan-online-)${V}(\\.zip)`, "g")],
  ["local/public/index.html", new RegExp(`(バージョン：)${V}(<)`, "g")],
  ["local/public/js/views/title.js", new RegExp(`(hero-meta">)${V}(｜)`, "g")],
  ["docs/PROTOCOL.md", new RegExp(`(version:")${V}(")`, "g")],
  ["online/e2e/online/pages.spec.js", new RegExp(`(getByText\\(")${V}("\\))`, "g")],
  // package-lock.json は「v」なしで、このパッケージ自身の2か所だけ（依存の version は触らない）
  ["online/package-lock.json", /("name": "n-cho-1-tan-online",\s*"version": ")\d+\.\d+\.\d+(")/g, ver.slice(1)]
];

let bad = 0;
for (const [file, re, value = ver] of TARGETS) {
  const path = join(ROOT, file);
  const src = readFileSync(path, "utf8");
  const hits = src.match(re);
  if (!hits) { console.error("版番号の場所が見つかりません：" + file); bad++; continue; }
  const out = src.replace(re, `$1${value}$2`);
  if (out === src) continue;
  if (check) { console.error("版番号が " + ver + " と違います：" + file); bad++; }
  else { writeFileSync(path, out); console.log("書き換え：" + file); }
}
// CHANGELOG.md にこの版の節があるか（版を上げたのに記録を書き忘れていないか）
if (check) {
  let cl = "";
  try { cl = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8"); } catch { /* 無い */ }
  if (!cl.includes("## [" + ver + "]")) { console.error("CHANGELOG.md に「## [" + ver + "]」の節がありません"); bad++; }
}

// 上の一覧に無い場所へ版番号が手書きされていないか（git で管理している画面・プログラム・設定のファイル。
// 文書（.md）は過去の版の話を書くので見ない。画面に出る版番号は必ず上の一覧から写す）
const listed = new Set(TARGETS.map(t => t[0]).concat(["CHANGELOG.md"]));
const files = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(f => f && !listed.has(f) && /\.(js|mjs|cjs|html|css|json|jsonc|toml|sh|yml)$/.test(f));
for (const f of files) {
  let src;
  try { src = readFileSync(join(ROOT, f), "utf8"); } catch { continue; }
  if (src.includes("\0")) continue; // 画像などは読まない
  for (const m of src.matchAll(/\bv\d+\.\d+\.\d+\b/g)) {
    console.error("一覧に無い場所に版番号 " + m[0] + " があります：" + f + "（scripts/sync-version.mjs の TARGETS に足すか、版番号を書かない）");
    bad++;
  }
}
if (bad) process.exit(1);
console.log("OK：版番号は " + ver + " です（" + TARGETS.length + " か所。ほかの場所に版番号の手書きはありません）");
