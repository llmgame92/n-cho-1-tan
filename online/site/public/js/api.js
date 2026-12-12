// N長1短 online の画面: HTTP の呼び出し（/api/health・/api/rooms）。画面には触れない。
// 通信先は、この画面を配っている同じサーバーだけ。

// 停止モード（運営者がオンライン版を止めている）：どの /api/* も 503 {ok:false, error:"maintenance"}（docs/PROTOCOL.md）
const isMaintenance = (res, data) => res.status === 503 && !!data && data.error === "maintenance";
async function readJson(res) {
  const text = await res.text();
  try { return { text, data: JSON.parse(text) }; } catch (e) { return { text, data: null }; }   // HTML が返るのは上限超えのとき
}

// オンライン対戦のサーバーが使えるか。{ ok:true } か { ok:false, limited, maintenance }。
// limited = 無料枠の上限（429 / Cloudflare の 1027 / 503 capacity）とみられる。maintenance = 停止モード
export async function checkOnline() {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    const { text, data } = await readJson(res);
    if (res.ok && data && data.ok) return { ok: true };
    if (isMaintenance(res, data)) return { ok: false, limited: false, maintenance: true };
    const limited = res.status === 429 || /1027|rate limit|capacity/i.test(text) || (data && data.error === "capacity") || (!data && res.status < 500);
    return { ok: false, limited, maintenance: false };
  } catch (e) {
    return { ok: false, limited: false, maintenance: false };
  }
}

// 部屋を作る。{ code } か { error, status, maintenance }。
export async function postRoom() {
  try {
    const res = await fetch("/api/rooms", { method: "POST" });
    const { data } = await readJson(res);
    if (res.ok && data && typeof data.code === "string") return { code: data.code };
    if (isMaintenance(res, data)) return { error: "", status: res.status, maintenance: true };
    return { error: (data && typeof data.error === "string" && data.error) || "部屋を作れませんでした", status: res.status };
  } catch (e) {
    return { error: "部屋を作れませんでした", status: 0 };
  }
}

// 部屋があるか。"yes" / "no"（404・400）/ "maintenance"（停止モード）/ "unknown"（つながらない・混雑など）。
export async function roomExists(code) {
  try {
    const res = await fetch("/api/rooms/" + encodeURIComponent(code), { cache: "no-store" });
    if (res.ok) return "yes";
    if (res.status === 404 || res.status === 400) return "no";
    if (res.status === 503 && isMaintenance(res, (await readJson(res)).data)) return "maintenance";
    return "unknown";
  } catch (e) {
    return "unknown";
  }
}
