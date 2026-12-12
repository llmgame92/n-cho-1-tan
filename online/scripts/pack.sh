#!/bin/sh
# 配布用の zip を site/public/download/ に作る（zip 自体と開発用のファイルは入れない）
set -e
cd "$(dirname "$0")/.."
VER=$(node -p "require('./package.json').version")
OUT="site/public/download/n-cho-1-tan-online-v${VER}.zip"
mkdir -p site/public/download
rm -f site/public/download/*.zip
zip -qr "$OUT" README.md package.json core site scripts \
  -x "*/node_modules/*" "*/.wrangler/*" "*.dev.vars" "site/public/download/*" "site/public/servers.json" "scripts/admin.sh" "*.DS_Store"
echo "$OUT"
