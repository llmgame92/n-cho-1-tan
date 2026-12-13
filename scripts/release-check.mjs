#!/usr/bin/env node
// 本番へ出す前の検査。online/package.json の deploy:core・deploy:site・deploy:local が最初にこれを実行し、
// 1つでも欠けていたら公開しない（ステージングの deploy:staging は対象外）。依存なし（git と gh を使う）。
//
// 本番に出してよいのは「タグを付けて GitHub に push し、CI が通った版」だけ：
//   1. 管理中のファイルに、コミットしていない変更が無い
//   2. main にいて、HEAD が GitHub の main と同じ（push 済み）
//   3. 版番号の写しが正本（online/package.json）と同じ（scripts/sync-version.mjs --check）
//   4. CHANGELOG.md にこの版の節（## [vX.Y.Z]）がある
//   5. タグ vX.Y.Z が HEAD を指していて、GitHub にも push してある
//      （タグの後にコミットを足したら、版を上げて新しいタグを付けるまで出せない）
//   6. GitHub の CI が HEAD で通っている
// 手順は docs/OPERATIONS.md の「版を出す」。
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = "llmgame92/n-cho-1-tan";
const run = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const errors = [];
const fail = msg => errors.push(msg);

const ver = "v" + JSON.parse(readFileSync(join(ROOT, "online/package.json"), "utf8")).version;

// 1. コミットしていない変更
if (run("git", ["status", "--porcelain", "--untracked-files=no"])) fail("コミットしていない変更があります（git status）");

// 2. main で、GitHub の main と同じ
const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
if (branch !== "main") fail("main ではありません（いま：" + branch + "）");
const head = run("git", ["rev-parse", "HEAD"]);
try {
  const remote = run("git", ["ls-remote", "origin", "refs/heads/main"]).split(/\s+/)[0];
  if (remote !== head) fail("HEAD が GitHub の main と違います（push していないか、GitHub の方が進んでいます）");
} catch { fail("GitHub の main を読めませんでした（git ls-remote origin）"); }

// 3. 版番号の写し
try { run("node", ["scripts/sync-version.mjs", "--check"]); }
catch (e) { fail("版番号の写しが正本と違います（node scripts/sync-version.mjs を実行）\n" + String(e.stderr || "").trim()); }

// 4. CHANGELOG.md の節
let changelog = "";
try { changelog = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8"); } catch { fail("CHANGELOG.md がありません"); }
if (!changelog.includes("## [" + ver + "]")) fail("CHANGELOG.md に「## [" + ver + "]」の節がありません");

// 5. タグ
let tagged = "";
try { tagged = run("git", ["rev-list", "-n", "1", ver]); } catch { /* 無い */ }
if (!tagged) fail("タグ " + ver + " がありません（git tag -a " + ver + " -m ...）");
else if (tagged !== head) fail("タグ " + ver + " が HEAD を指していません。タグの後に変更を足したなら、版を上げて新しいタグを付けてください");
try {
  const remoteTag = run("git", ["ls-remote", "origin", "refs/tags/" + ver + "^{}"]).split(/\s+/)[0];
  if (remoteTag !== head) fail("タグ " + ver + " を GitHub に push していません（git push origin " + ver + "）");
} catch { fail("GitHub のタグを読めませんでした"); }

// 6. CI
try {
  const runs = JSON.parse(run("gh", ["run", "list", "-R", REPO, "--commit", head, "--workflow", "ci.yml", "--json", "status,conclusion"]));
  if (!runs.length) fail("このコミットの CI が見つかりません（GitHub で CI が動いたか確かめてください）");
  else if (!runs.some(r => r.status === "completed" && r.conclusion === "success")) fail("このコミットの CI がまだ通っていません（" + runs.map(r => r.status + "/" + (r.conclusion || "-")).join("・") + "）");
} catch { fail("CI の結果を読めませんでした（gh が使えるか確かめてください）"); }

if (errors.length) {
  console.error("本番には出せません（" + ver + "）：");
  errors.forEach(e => console.error("・" + e));
  console.error("手順は docs/OPERATIONS.md の「版を出す」を見てください。ステージングなら npm run deploy:staging。");
  process.exit(1);
}
console.log("OK：" + ver + "（" + head.slice(0, 7) + "）は、タグ・CHANGELOG・push・CI がそろっています。本番に出せます");
