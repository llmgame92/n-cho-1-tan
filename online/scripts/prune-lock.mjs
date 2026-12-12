// 配布 zip 用の package-lock.json を作る（pack.sh から）。
//   node scripts/prune-lock.mjs <元の package-lock.json> <配布用の package.json> <書き出す先>
// 元の lock から、配布用の package.json の依存（wrangler だけ）からたどれる項目だけを残す（試験用の @playwright/test などを外す）。
// ネットワークを使わずに作るので、配布物の wrangler とその依存は、リポジトリの lock と同じ版・同じ integrity になる。
import fs from "node:fs";

const [lockPath, pkgPath, outPath] = process.argv.slice(2);
const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
if (lock.lockfileVersion !== 3 || !lock.packages || !lock.packages[""]) throw new Error("lockfileVersion 3 の package-lock.json だけを扱えます");
const all = lock.packages;

// node の探し方：from の node_modules → 親の node_modules → … → 根
function resolve(name, from) {
  let dir = from;
  for (;;) {
    const cand = (dir ? dir + "/" : "") + "node_modules/" + name;
    if (Object.hasOwn(all, cand)) return cand;
    if (!dir) return null;
    const i = dir.lastIndexOf("/node_modules/");
    dir = i < 0 ? "" : dir.slice(0, i);
  }
}

const rootDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
const keep = new Set();
const queue = [];
for (const name of Object.keys(rootDeps)) {
  const p = resolve(name, "");
  if (!p) throw new Error("lock に " + name + " がありません");
  queue.push(p);
}
while (queue.length) {
  const p = queue.pop();
  if (keep.has(p)) continue;
  keep.add(p);
  const e = all[p];
  const deps = { ...(e.dependencies || {}), ...(e.optionalDependencies || {}), ...(e.peerDependencies || {}) };
  for (const name of Object.keys(deps)) {
    const r = resolve(name, p);
    if (r) queue.push(r);
    else if (!(e.optionalDependencies && name in e.optionalDependencies) && !(e.peerDependenciesMeta && e.peerDependenciesMeta[name] && e.peerDependenciesMeta[name].optional)) {
      throw new Error(p + " の依存 " + name + " が lock にありません");
    }
  }
}

const packages = { "": { ...all[""], devDependencies: pkg.devDependencies } };
if (pkg.dependencies) packages[""].dependencies = pkg.dependencies; else delete packages[""].dependencies;
for (const p of Object.keys(all)) if (p && keep.has(p)) packages[p] = all[p];
const out = { ...lock, packages };
fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n");
console.error("package-lock.json：" + (Object.keys(all).length - 1) + " 項目のうち " + keep.size + " 項目を残しました");
