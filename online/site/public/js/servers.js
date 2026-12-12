// N長1短 online の画面: みんなのサーバー（有志が立てたサーバーの一覧）。
// 一覧は公式サーバーの servers.json（運営者が承認したものだけ）を読み、稼働は各サーバーの /api/health で確かめる。
// 送るのは GET だけで、名前やトークンなどは送らない。

import { OFFICIAL_URL, SELFHOST_URL, TERMS_URL } from "./config.js";
import { esc } from "./util.js";
import { render } from "./render.js";

// ---------------------------------------------------------------------------
// みんなのサーバー（servers.json は運営者が承認したものだけ。稼働は各サーバーの /api/health で確かめる）
// ---------------------------------------------------------------------------
export const Servers = { list: null, status: {}, loading: false, open: false };

export async function loadServers() {
  if (Servers.loading || Servers.list) return;
  Servers.loading = true;
  try {
    const res = await fetch(OFFICIAL_URL + "servers.json", { cache: "no-store" });
    const data = await res.json();
    Servers.list = Array.isArray(data) ? data.filter(x => x && typeof x.url === "string" && /^https:\/\/[^/]+$/.test(x.url)) : [];
  } catch (e) {
    Servers.list = [];
  }
  Servers.loading = false;
  render();
  Servers.list.forEach(async x => {
    Servers.status[x.url] = "checking";
    try {
      const res = await fetch(x.url + "/api/health", { cache: "no-store", signal: AbortSignal.timeout(6000) });
      const d = await res.json();
      Servers.status[x.url] = d && d.ok && d.app === "n-cho-1-tan-online" ? "up" : "down";
    } catch (e) {
      Servers.status[x.url] = "down";
    }
    render();
  });
}

export function toggleServers() {
  Servers.open = !Servers.open;
  SFX.select();
  if (Servers.open) loadServers();
  render();
}

export function serversHtml() {
  if (!Servers.list) return '<p class="muted" style="margin:0;">読み込んでいます…</p>';
  const others = Servers.list.filter(x => new URL(x.url).host !== location.host);
  if (!others.length) {
    return '<p class="muted" style="margin:0;">まだ掲載されたサーバーはありません。自分で立てたら<a href="' + SELFHOST_URL + '#apply" style="color:inherit;text-decoration:underline">掲載を申し込めます</a>。</p>';
  }
  const label = { up: '<span class="srv-up">● 稼働中</span>', down: '<span class="srv-down">● 停止中</span>', checking: '<span class="muted">確認中…</span>' };
  return (
    '<ul class="srv-list">' +
      others.map(x => (
        '<li class="srv-item">' +
          '<div><strong>' + esc(x.name || new URL(x.url).host) + '</strong> ' + (label[Servers.status[x.url]] || "") +
            '<div class="muted" style="font-size:12px;">' + esc(new URL(x.url).host) + (x.note ? '｜' + esc(x.note) : '') + '</div></div>' +
          '<a class="btn subtle mini" href="' + esc(x.url) + '/" target="_blank" rel="noopener noreferrer nofollow">開く ↗</a>' +
        '</li>'
      )).join("") +
    '</ul>' +
    '<p class="muted" style="margin:6px 0 0; font-size:12px;">有志が運営する外部のサーバーです。内容・安全性・データの扱いは各運営者の責任で、このサイトは保証しません（<a href="' + TERMS_URL + '#servers" style="color:inherit;text-decoration:underline">免責事項</a>）。</p>'
  );
}
