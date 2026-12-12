// N長1短 online の画面: 小道具（HTML エスケープ esc()・トースト・コピー）。
// 画面に出す文字は必ず esc() を通してから HTML に入れる。このファイルは読み込んだだけでは DOM に触れない（node:test から esc() を読むため）。

export function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// トースト（画面下の短いお知らせ）。role="status" なので読み上げられる。
// 見えるようにしてから次の描画で文字を入れる（見えない間に入れた文字は読み上げられないため）。
let toastTimer = null;
export function showToast(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  clearTimeout(toastTimer);
  t.textContent = "";
  t.classList.add("show");
  requestAnimationFrame(() => { t.textContent = String(msg); });
  toastTimer = setTimeout(() => t.classList.remove("show"), Math.min(6000, 2600 + String(msg).length * 40));
}

// 画面には出さず、読み上げだけする（段階が進んだ・つながった など）。#sr-live は見えない領域
let lastSaid = "";
export function announce(msg) {
  const el = document.getElementById("sr-live");
  if (!el) return;
  const text = String(msg);
  // 同じ文を続けて入れると読まれないので、いったん空にする
  el.textContent = text === lastSaid ? "" : el.textContent;
  lastSaid = text;
  requestAnimationFrame(() => { el.textContent = text; });
}

// コピー。クリップボードが使えない（LAN の http など）ときは、fallbackId の欄を選んで、長押しでコピーするよう案内する
export function copyText(text, msg, fallbackId) {
  const manual = () => {
    const el = fallbackId && document.getElementById(fallbackId);
    if (el) { el.focus(); el.select(); showToast("選んだ文字を長押し（右クリック）してコピーしてください"); }
    else showToast(text);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => showToast(msg)).catch(manual);
  else manual();
}
