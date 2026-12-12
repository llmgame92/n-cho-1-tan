#!/usr/bin/env node
// shared/ の正本（*.js）を、scripts/sync-shared.json の targets にバイト単位で同じ写しとして置く。
//
//   node scripts/sync-shared.mjs           写しを作り直す（正本に無いファイルが写し先にあれば消す）
//   node scripts/sync-shared.mjs --check   写しが正本と同じかだけを確かめる。違えば一覧を出して終了コード 1（CI 用）
//
// shared/limits.js だけは正本ではなく、online/core/src/limits.js（上限の正本）から共有デッキの上限を
// 写して作る生成物。これも --check で食い違いを確かめる。
//
// shared/ui/ は両方の版の画面で共通の部品（同じ HTML を作る parts.js と、同じ見た目の ui.css）の正本。
// scripts/sync-shared.json の ui に書いた先へ、拡張子ごとに写す（js は画面の js/ui/、css は公開フォルダの直下）。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHARED = path.join(ROOT, "shared");
const LIMITS_SRC = path.join(ROOT, "online/core/src/limits.js");
const LIMIT_NAMES = ["DECK_CODE_MAX_LEN", "DECK_JSON_MAX_BYTES", "DECK_MAX_ADDED", "DECK_CARD_MAX_LEN"];
const check = process.argv.includes("--check");

const config = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/sync-shared.json"), "utf8"));
const problems = [];

// 1. shared/limits.js を online/core/src/limits.js から作る
const limits = await import(pathToFileURL(LIMITS_SRC).href);
let limitsText =
  "// 共有デッキのコードの上限。online/core/src/limits.js（上限の正本）から scripts/sync-shared.mjs が作る生成物なので、\n" +
  "// ここは直さない（limits.js を直して `node scripts/sync-shared.mjs` を実行する）。\n";
for (const name of LIMIT_NAMES) {
  if (!Number.isFinite(limits[name])) throw new Error(`${LIMITS_SRC} に ${name} がありません`);
  limitsText += `export const ${name} = ${limits[name]};\n`;
}
const limitsPath = path.join(SHARED, "limits.js");
const current = fs.existsSync(limitsPath) ? fs.readFileSync(limitsPath, "utf8") : null;
if (current !== limitsText) {
  if (check) problems.push("shared/limits.js が online/core/src/limits.js と食い違っている");
  else fs.writeFileSync(limitsPath, limitsText);
}

// 2. 正本の *.js を各写し先へ
const files = fs.readdirSync(SHARED).filter(f => f.endsWith(".js")).sort();
for (const target of config.targets) {
  const dir = path.join(ROOT, target);
  if (!check) fs.mkdirSync(dir, { recursive: true });
  for (const f of files) {
    const want = fs.readFileSync(path.join(SHARED, f));
    const dest = path.join(dir, f);
    const have = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
    if (have && Buffer.compare(have, want) === 0) continue;
    if (check) problems.push(`${target}/${f} が shared/${f} と${have ? "違う" : "無い"}`);
    else fs.writeFileSync(dest, want);
  }
  const extra = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => !files.includes(f)) : [];
  for (const f of extra) {
    if (check) problems.push(`${target}/${f} は shared/ に無い（古い写し）`);
    else fs.rmSync(path.join(dir, f), { recursive: true });
  }
}

// 3. 画面の共通部品（shared/ui/）を、拡張子ごとの写し先へ
const UI = path.join(SHARED, "ui");
const uiDone = [];
for (const rule of config.ui || []) {
  const uiFiles = fs.readdirSync(UI).filter(f => f.endsWith(rule.ext)).sort();
  for (const target of rule.targets) {
    const dir = path.join(ROOT, target);
    if (!check) fs.mkdirSync(dir, { recursive: true });
    for (const f of uiFiles) {
      const want = fs.readFileSync(path.join(UI, f));
      const dest = path.join(dir, f);
      const have = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
      if (have && Buffer.compare(have, want) === 0) continue;
      if (check) problems.push(`${target}/${f} が shared/ui/${f} と${have ? "違う" : "無い"}`);
      else fs.writeFileSync(dest, want);
    }
    // 写し先が写し専用のフォルダ（own: true）なら、正本に無いファイルは古い写しとして扱う
    if (rule.own) {
      const extra = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => !uiFiles.includes(f)) : [];
      for (const f of extra) {
        if (check) problems.push(`${target}/${f} は shared/ui/ に無い（古い写し）`);
        else fs.rmSync(path.join(dir, f), { recursive: true });
      }
    }
  }
  uiDone.push(...uiFiles);
}

if (problems.length) {
  console.error("shared/ の写しがずれています。`node scripts/sync-shared.mjs` を実行してください：\n  " + problems.join("\n  "));
  process.exit(1);
}
console.log(check ? `OK：${config.targets.length} か所の写しは shared/ と同じです（${files.join("・")}${uiDone.length ? "・ui/" + uiDone.join("・ui/") : ""}）`
                  : `写しました：${files.join("・")} → ${config.targets.join("・")}${uiDone.length ? "、ui/" + uiDone.join("・ui/") : ""}`);
