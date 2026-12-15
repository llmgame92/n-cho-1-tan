#!/bin/sh
# 自分でホストする人向けの配布 zip を site/public/download/ に作る（npm run pack。deploy:site も先にこれを実行する）。
# 作業ツリーではなく、コミット済みの中身（git archive HEAD）から作る（コミットしていない変更・手元の秘密・生成物を入れない）。
# 入れるもの：README.md・core/・site/・試験用の項目を外した package.json と、それに合わせた package-lock.json
#             （wrangler とその依存だけ。版はリポジトリの lock と同じに固定する：scripts/prune-lock.mjs）。
# 入れないもの：zip 自体・node_modules・.wrangler・.dev.vars・運営者用の admin.sh・試験（test/・e2e/・wrangler.test.jsonc・wrangler.e2e.jsonc）。
# 配布物の画面は検索に出ない設定にする（_headers に X-Robots-Tag: noindex を足し、robots.txt・sitemap.xml を外す）。
# core/wrangler.jsonc の MAINTENANCE は、リポジトリで "1"（停止モード）にしてあっても、zip の中では必ず "0" にする。
set -e
cd "$(dirname "$0")/.."
ROOT=$(git rev-parse --show-toplevel)
PREFIX=$(git rev-parse --show-prefix) # リポジトリの根からの online/ の位置（例 "online/"）
VER=$(git show "HEAD:${PREFIX}package.json" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).version))')
OUT="$(pwd)/site/public/download/n-cho-1-tan-online-v${VER}.zip"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/src" "$TMP/pkg" site/public/download
rm -f site/public/download/*.zip

# コミット済みの online/ を取り出す
(cd "$ROOT" && git archive --format=tar HEAD "${PREFIX}README.md" "${PREFIX}package.json" "${PREFIX}package-lock.json" "${PREFIX}core" "${PREFIX}site") \
  | tar -x -C "$TMP/src"
SRC="$TMP/src/${PREFIX}"

# 遊ぶ・置くのに要る項目だけを残した package.json（wrangler は lock と同じ版に固定する）
node -e '
  const fs = require("fs");
  const [src, out] = process.argv.slice(1);
  const p = JSON.parse(fs.readFileSync(src + "package.json", "utf8"));
  const lock = JSON.parse(fs.readFileSync(src + "package-lock.json", "utf8"));
  const w = lock.packages && lock.packages["node_modules/wrangler"];
  if (!w || !w.version) throw new Error("package-lock.json に wrangler がありません");
  const keep = ["dev", "deploy:core", "deploy:site"];
  p.scripts = Object.fromEntries(Object.entries(p.scripts).filter(([k]) => keep.includes(k)));
  // 配布物には pack.sh も、運営者用の本番前の検査（../scripts/release-check.mjs）も無い
  p.scripts["deploy:core"] = "cd core && wrangler deploy";
  p.scripts["deploy:site"] = "cd site && wrangler pages deploy --branch main";
  p.devDependencies = { wrangler: w.version };
  fs.writeFileSync(out, JSON.stringify(p, null, 2) + "\n");
' "$SRC" "$TMP/pkg/package.json"
node scripts/prune-lock.mjs "$SRC/package-lock.json" "$TMP/pkg/package.json" "$TMP/pkg/package-lock.json"

cp "$SRC/README.md" "$TMP/pkg/"
rsync -a --exclude 'wrangler.test.jsonc' --exclude 'wrangler.e2e.jsonc' "$SRC/core" "$TMP/pkg/"
rsync -a --exclude 'public/download' "$SRC/site" "$TMP/pkg/"

# 自分で立てたサーバーは検索に出さない（公式のサイトだけを検索に出す。robots.txt・sitemap.xml は公式の URL なので入れない）
rm -f "$TMP/pkg/site/public/robots.txt" "$TMP/pkg/site/public/sitemap.xml"
awk '{ print } $0 == "/*" && !done { print "  X-Robots-Tag: noindex, nofollow"; done = 1 }' "$TMP/pkg/site/public/_headers" > "$TMP/_headers"
mv "$TMP/_headers" "$TMP/pkg/site/public/_headers"
if ! grep -q 'X-Robots-Tag: noindex, nofollow' "$TMP/pkg/site/public/_headers"; then
  echo "pack.sh: site/public/_headers に noindex を入れられませんでした" >&2
  exit 1
fi

# 停止モードのまま配らない
sed -E 's/("MAINTENANCE"[[:space:]]*:[[:space:]]*)"[^"]*"/\1"0"/' "$TMP/pkg/core/wrangler.jsonc" > "$TMP/wrangler.jsonc"
mv "$TMP/wrangler.jsonc" "$TMP/pkg/core/wrangler.jsonc"
if ! grep -q '"MAINTENANCE": "0"' "$TMP/pkg/core/wrangler.jsonc" || grep -Eq '"MAINTENANCE"[[:space:]]*:[[:space:]]*"[^0"]' "$TMP/pkg/core/wrangler.jsonc"; then
  echo "pack.sh: core/wrangler.jsonc の MAINTENANCE を \"0\" にできませんでした" >&2
  exit 1
fi

(cd "$TMP/pkg" && zip -qrX "$OUT" .)
echo "site/public/download/n-cho-1-tan-online-v${VER}.zip"
