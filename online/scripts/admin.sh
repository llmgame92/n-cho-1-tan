#!/bin/sh
# 運営者用：受付箱（掲載の申し込み・お問い合わせ）を読む／消す。
#   sh scripts/admin.sh inbox
#   sh scripts/admin.sh delete '<key>'
# 合言葉は ~/.config/n1tan-online/admin_token（画面に出さない）。
set -e
BASE="${N1TAN_BASE:-https://n-cho-1-tan-online.pages.dev}"
TOKEN=$(cat "${N1TAN_TOKEN_FILE:-$HOME/.config/n1tan-online/admin_token}")
case "$1" in
  inbox)  curl -s -H "Authorization: Bearer $TOKEN" "$BASE/api/admin/inbox" ;;
  delete) curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
            --data "$(node -e 'console.log(JSON.stringify({key:process.argv[1]}))' "$2")" "$BASE/api/admin/delete" ;;
  *) echo "usage: $0 inbox | delete <key>"; exit 1 ;;
esac
echo
