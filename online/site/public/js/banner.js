// N長1短 online の画面: 画面下のバナー（公式サーバーだけ）。

import { BANNER_ENABLED, IS_OFFICIAL } from "./config.js";
import { loadBannerClosedAt, saveBannerClosedAt } from "./storage.js";

const BANNER_HIDE_MS = 3 * 60 * 60 * 1000; // × を押したら、そのプレー中（3時間）は出さない

// ---------------------------------------------------------------------------
// 画面下のバナー（公式サーバーだけ）。× を押したら、そのプレー中は出さない：
// 押した時刻をブラウザに保存し、3時間は別のタブ・読み込み直し・再接続でも出さない。
// 保存できないブラウザでも、開いているページの中では出さない。
// ---------------------------------------------------------------------------
let closedAt = null;   // 最初に描くときに1回だけ読む（描き直しのたびに localStorage を読まない）
function bannerClosed() {
  if (closedAt === null) closedAt = loadBannerClosedAt();
  return closedAt > 0 && Date.now() - closedAt < BANNER_HIDE_MS;
}
export function closeBanner() {
  closedAt = Date.now();
  saveBannerClosedAt(closedAt);
  renderBanner();
}
export function renderBanner() {
  let el = document.getElementById("pr-banner");
  const show = BANNER_ENABLED && IS_OFFICIAL && !bannerClosed();
  document.body.classList.toggle("has-banner", show);
  if (!show) { if (el) el.remove(); document.body.style.removeProperty("--pr-h"); return; }
  if (el) return;
  el = document.createElement("aside");
  el.id = "pr-banner";
  el.className = "pr-banner";
  el.setAttribute("aria-label", "お知らせ（PR）");
  el.innerHTML =
    '<a class="pr-link" href="https://www.youtube.com/channel/UCxLYtjFKjr1uy1T6suXTkOA" target="_blank" rel="noopener noreferrer">' +
      '<span class="pr-tag">PR</span>' +
      '<span class="pr-badge">LLM実験ノート</span>' +
      '<span class="pr-text"><strong>こんなゲーム、AI で作りたい人へ</strong><small>YouTube「LLM実験ノート」で AI を試そう</small></span>' +
      '<span class="pr-cta">見る ▶</span>' +
    '</a>' +
    '<button type="button" class="pr-close" aria-label="このお知らせを閉じる" data-action="close-banner">×</button>';
  document.body.appendChild(el);
  // 端末ごとに文字の幅が違うので、実際の高さを --pr-h に入れ、下の決定ボタンなどをその上に置く（CSSOM なので CSP の style-src に触れない）。
  // 長所を選ぶ・投票のあいだと、高さの低い画面（横向きのスマホ）では出さない（online.css が --banner-h を 0 にする）
  const fit = () => { if (el.isConnected) document.body.style.setProperty("--pr-h", el.offsetHeight + "px"); };
  fit();
  if (window.ResizeObserver) new ResizeObserver(fit).observe(el);
  else window.addEventListener("resize", fit);
}
