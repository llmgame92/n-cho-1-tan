// 免責事項（terms.html）と自分でホストする方法（selfhost.html）のページ。
// ホスト名を表示し、有志のサーバーでは「公式ではない」旨を出す。お問い合わせのフォームを /api/contact へ送る。
"use strict";
(function () {
  const OFFICIAL_HOST = "n-cho-1-tan-online.pages.dev";
  const official = location.hostname === OFFICIAL_HOST || location.hostname.endsWith("." + OFFICIAL_HOST);
  document.querySelectorAll(".host-name").forEach(el => { el.textContent = location.host; });
  const note = document.getElementById("community-note");
  if (note && !official) note.hidden = false;

  async function post(path, body, resultEl, okText) {
    resultEl.className = "doc-result";
    resultEl.textContent = "送信しています…";
    try {
      const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      let data = {};
      try { data = await res.json(); } catch (e) { /* 上限のときは JSON でない */ }
      if (res.ok && data.ok) { resultEl.className = "doc-result ok"; resultEl.textContent = okText; return true; }
      resultEl.className = "doc-result ng";
      resultEl.textContent = data.error || "送れませんでした。サーバーが混み合っている可能性があります。時間をおいてお試しください。";
    } catch (e) {
      resultEl.className = "doc-result ng";
      resultEl.textContent = "送れませんでした。時間をおいてお試しください。";
    }
    return false;
  }

  const contact = document.getElementById("contact-form");
  if (contact) contact.addEventListener("submit", async ev => {
    ev.preventDefault();
    const ok = await post("/api/contact", {
      kind: document.getElementById("c-kind").value,
      message: document.getElementById("c-message").value,
      reply: document.getElementById("c-reply").value
    }, document.getElementById("contact-result"), "送信しました。ありがとうございます。");
    if (ok) contact.reset();
  });
})();
