// 免責事項（terms.html）と自分でホストする方法（selfhost.html）のページ。<script type="module"> で読み込む。
// ホスト名と版を表示し、有志のサーバーでは「公式ではない」旨を出す。お問い合わせのフォームを /api/contact へ送る。
import { APP_VERSION, IS_OFFICIAL } from "./config.js";

document.querySelectorAll(".host-name").forEach(el => { el.textContent = location.host; });
document.querySelectorAll(".app-version").forEach(el => { el.textContent = APP_VERSION; });
const note = document.getElementById("community-note");
if (note && !IS_OFFICIAL) note.hidden = false;

async function post(path, body, resultEl, okText) {
  resultEl.className = "doc-result";
  resultEl.textContent = "送信しています…";
  try {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    let data = {};
    try { data = await res.json(); } catch (e) { /* 上限のときは JSON でない */ }
    if (res.ok && data.ok) { resultEl.className = "doc-result ok"; resultEl.textContent = okText; return true; }
    resultEl.className = "doc-result ng";
    resultEl.textContent = data.error === "maintenance" ? "オンライン版を一時停止しているため、いまは送れません。時間をおいてお試しください。"
      : data.error === "capacity" ? "送れませんでした。サーバーが混み合っています。時間をおいてお試しください。"
      : (typeof data.error === "string" && data.error) || "送れませんでした。サーバーが混み合っている可能性があります。時間をおいてお試しください。";
  } catch (e) {
    resultEl.className = "doc-result ng";
    resultEl.textContent = "送れませんでした。時間をおいてお試しください。";
  }
  return false;
}

const contact = document.getElementById("contact-form");
let sending = false;
if (contact) contact.addEventListener("submit", async ev => {
  ev.preventDefault();
  if (sending) return;   // 二度押しで2通送らない
  sending = true;
  const btn = contact.querySelector('button[type="submit"], button:not([type])');
  if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
  try {
    const ok = await post("/api/contact", {
      kind: document.getElementById("c-kind").value,
      message: document.getElementById("c-message").value,
      reply: document.getElementById("c-reply").value
    }, document.getElementById("contact-result"), "送信しました。ありがとうございます。");
    if (ok) contact.reset();
  } finally {
    sending = false;
    if (btn) { btn.disabled = false; btn.removeAttribute("aria-busy"); }
  }
});
