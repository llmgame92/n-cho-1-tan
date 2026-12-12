// N長1短 online の画面: HTTP の呼び出し（/api/health・/api/rooms）。画面には触れない。
// 通信先は、この画面を配っている同じサーバーだけ。

// オンライン対戦のサーバーが使えるか。{ ok:true } か { ok:false, limited }。
// limited = 無料枠の上限（429 / Cloudflare の 1027 / 503 capacity）とみられる。
export async function checkOnline() {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { /* HTML が返るのは上限超えのとき */ }
    if (res.ok && data && data.ok) return { ok: true };
    const limited = res.status === 429 || /1027|rate limit|capacity/i.test(text) || (data && data.error === "capacity") || (!data && res.status < 500);
    return { ok: false, limited };
  } catch (e) {
    return { ok: false, limited: false };
  }
}

// 部屋を作る。{ code } か { error, status }。
export async function postRoom() {
  try {
    const res = await fetch("/api/rooms", { method: "POST" });
    let data = null;
    try { data = await res.json(); } catch (e) { /* JSON でないのは上限超えのとき */ }
    if (res.ok && data && typeof data.code === "string") return { code: data.code };
    return { error: (data && typeof data.error === "string" && data.error) || "部屋を作れませんでした", status: res.status };
  } catch (e) {
    return { error: "部屋を作れませんでした", status: 0 };
  }
}

// 部屋があるか。"yes" / "no"（404・400）/ "unknown"（つながらない・混雑など）。
export async function roomExists(code) {
  try {
    const res = await fetch("/api/rooms/" + encodeURIComponent(code), { cache: "no-store" });
    if (res.ok) return "yes";
    if (res.status === 404 || res.status === 400) return "no";
    return "unknown";
  } catch (e) {
    return "unknown";
  }
}
