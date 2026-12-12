#!/bin/sh
# 公開中のサイトの画面のファイルが、このリポジトリのファイルと同じかを確かめる。
#
#   sh scripts/verify-deploy.sh            # いま取り出している commit と比べる
#
# 公開中の URL から各ファイルを取り出し、リポジトリのファイルと SHA-256 を比べて、
# 一致（OK）か不一致（NG）かを1行ずつ出す。最後に件数を出し、NG が1件でもあれば終了コード 1。
# Cloudflare Pages は置いたファイルを手を加えずに配るので、中身が同じならハッシュも一致する。
#
# 確かめられないもの（このスクリプトの対象外）
#   - _headers（配信の設定。中身はレスポンスのヘッダとして見える：curl -I で確かめられる）
#   - online/site/functions/ と online/core/（サーバー側のコード。外から取り出す方法が無い）
#   - 自分でホストする人向けの配布 zip（online/scripts/pack.sh でこのリポジトリから作る）
set -u
cd "$(dirname "$0")/.."

LOCAL_URL="${LOCAL_URL:-https://n-cho-1-tan.pages.dev}"
ONLINE_URL="${ONLINE_URL:-https://n-cho-1-tan-online.pages.dev}"

if command -v sha256sum >/dev/null 2>&1; then SHA="sha256sum"; else SHA="shasum -a 256"; fi
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
ok=0; ng=0

check() { # $1=リポジトリのフォルダ $2=公開先の URL
  for f in $(git ls-files "$1" | grep -v '/_headers$'); do
    rel=${f#"$1"/}
    url="$2/$rel"
    if ! curl -fsSL --max-time 30 -H 'Cache-Control: no-cache' -o "$TMP/body" "$url"; then
      echo "NG  取り出せない  $url"; ng=$((ng+1)); continue
    fi
    want=$(git show "HEAD:$f" | $SHA | cut -d' ' -f1)
    got=$($SHA < "$TMP/body" | cut -d' ' -f1)
    if [ "$want" = "$got" ]; then echo "OK  $url"; ok=$((ok+1))
    else echo "NG  不一致        $url"; ng=$((ng+1)); fi
  done
}

echo "比べる commit: $(git rev-parse HEAD)"
check local/public "$LOCAL_URL"
check online/site/public "$ONLINE_URL"
echo "一致 $ok 件 / 不一致 $ng 件"
[ "$ng" -eq 0 ]
