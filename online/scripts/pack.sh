#!/bin/sh
# 自分でホストする人向けの配布 zip を site/public/download/ に作る。
# 入れるもの：README.md・core/・site/・遊ぶのに要る scripts と、試験用の項目を外した package.json。
# 入れないもの：zip 自体・node_modules・.wrangler・.dev.vars・運営者用の admin.sh・試験（test/・e2e/・wrangler.test.jsonc）。
set -e
cd "$(dirname "$0")/.."
VER=$(node -p "require('./package.json').version")
OUT="$(pwd)/site/public/download/n-cho-1-tan-online-v${VER}.zip"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/pkg" site/public/download
rm -f site/public/download/*.zip

# 遊ぶ・置くのに要る項目だけを残した package.json
node -e '
  const p = require("./package.json");
  const keep = ["dev", "deploy:core", "deploy:site"];
  p.scripts = Object.fromEntries(Object.entries(p.scripts).filter(([k]) => keep.includes(k)));
  p.devDependencies = { wrangler: p.devDependencies.wrangler };
  require("fs").writeFileSync(process.argv[1], JSON.stringify(p, null, 2) + "\n");
' "$TMP/pkg/package.json"

cp README.md "$TMP/pkg/"
rsync -a --exclude node_modules --exclude .wrangler --exclude '*.dev.vars' --exclude .DS_Store \
  --exclude 'wrangler.test.jsonc' --exclude 'wrangler.e2e.jsonc' core "$TMP/pkg/"
rsync -a --exclude .wrangler --exclude .DS_Store --exclude 'public/download' site "$TMP/pkg/"

(cd "$TMP/pkg" && zip -qr "$OUT" .)
echo "site/public/download/n-cho-1-tan-online-v${VER}.zip"
