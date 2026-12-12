// N長1短 online の画面: テーマのカットイン（対戦の始め）と回戦のカットイン（毎回の始め）。index.html の #cutin に出す。
//   ・テーマ：約2.5秒。回戦：約2秒。第1回戦はテーマの直後に回戦を続けて出す
//   ・タップ（クリック）・Enter・Space で次へ（最後なら閉じる）。Esc で全部閉じる
//   ・締め切りの時計は止めない（画面の後ろはもう出来上がっていて、閉じればすぐ選べる）
//   ・端末の「動きを減らす」（prefers-reduced-motion）が ON なら、動かさずに1枚1秒だけ出す
//   ・効果音は sfx.js（音 OFF なら SFX が鳴らさない）。読み上げは session.js が段階の文として #sr-live に流す
// 出すかどうか（途中から入り直した人・開き直した人には出さない）は session.js が決める。

import { SFX } from "./sfx.js";
import { reducedMotion } from "./fx.js";
import { esc } from "./util.js";

const THEME_MS = 2500;
const ROUND_MS = 2000;
const STILL_MS = 1000;

let queue = [];
let timer = null;

function box() { return document.getElementById("cutin"); }

export function cutinOpen() { const el = box(); return !!el && !el.hidden; }

function themeHtml(v) {
  const pos = v.position || { icon: "", name: "", desc: "" };
  return (
    '<div class="cutin-band"><div class="cutin-kicker">今回のテーマ</div>' +
      '<div class="cutin-name"><span class="cutin-icon">' + esc(pos.icon) + '</span> ' + esc(pos.name) + '</div></div>' +
    '<p class="cutin-q">この人を<em>「' + esc(pos.name) + '」</em>として<br>許せるかで選ぼう</p>' +
    '<p class="cutin-sub">' + esc(pos.desc) + '</p>' +
    '<p class="cutin-rounds">全' + Number(v.maxRounds) + '回戦</p>' +
    '<p class="cutin-skip">タップで閉じる</p>'
  );
}

function roundHtml(v) {
  const round = Number(v.round) || 1;
  const max = Number(v.maxRounds) || 3;
  let marks = "";
  for (let i = 1; i <= max; i++) marks += i <= round ? "●" : "○";
  const pos = v.position || { icon: "", name: "" };
  const bj = v.flaws && v.flaws.hasHidden;
  return (
    '<div class="round-title">第' + round + '回戦<div class="round-title-sub">全' + max + '回戦　' + marks.split("").join(" ") + '</div></div>' +
    '<div class="cutin-flaws">' +
      '<div class="flaw-card cutin-flaw"><div class="flaw-kicker">短所' + (bj ? ' ①' : '') + '</div><div class="flaw-text">' + esc(v.flaws ? v.flaws.visible : "") + '</div></div>' +
      (bj ? '<div class="flaw-card cutin-flaw cutin-flaw--hidden"><div class="flaw-kicker">短所 ②</div><div class="flaw-text">裏向き（投票でオープン）</div></div>' : '') +
    '</div>' +
    '<p class="cutin-q cutin-q--small">テーマ <em>' + esc(pos.icon) + ' ' + esc(pos.name) + '</em> ／ 1枚以上、少ないほど強い</p>' +
    '<p class="cutin-skip">タップで閉じる</p>'
  );
}

function showNext() {
  clearTimeout(timer);
  const el = box();
  const st = queue.shift();
  if (!el) return;
  if (!st) { hide(); return; }
  const still = reducedMotion();
  // 回戦のカットインは mockup.html と同じ "cutin round-cut"
  el.className = "cutin cutin--" + st.kind + (st.kind === "round" ? " round-cut" : "") + (still ? " cutin--still" : "");
  el.innerHTML = st.html;
  el.hidden = false;
  document.body.classList.add("cutin-open");
  try { st.kind === "theme" ? SFX.gong() : SFX.submit(); } catch (e) { /* 音が鳴らない環境でも続ける */ }
  timer = setTimeout(showNext, still ? STILL_MS : st.ms);
}

function hide() {
  clearTimeout(timer);
  timer = null;
  queue = [];
  const el = box();
  if (el) { el.hidden = true; el.innerHTML = ""; el.className = "cutin"; }
  document.body.classList.remove("cutin-open");
}

// withTheme：テーマのカットインを先に出す（対戦の始め＝第1回戦）
export function playRoundCutins(v, withTheme) {
  hide();
  if (withTheme) queue.push({ kind: "theme", html: themeHtml(v), ms: THEME_MS });
  queue.push({ kind: "round", html: roundHtml(v), ms: ROUND_MS });
  showNext();
}

export function skipCutin() { if (cutinOpen()) showNext(); }
export function closeCutins() { hide(); }

export function initCutin() {
  const el = box();
  if (!el) return;
  el.addEventListener("click", ev => { ev.preventDefault(); skipCutin(); });
  // 出ているあいだのキー：後ろの画面のボタンに届かないよう、先に受け取る
  document.addEventListener("keydown", ev => {
    if (!cutinOpen()) return;
    if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closeCutins(); }
    else if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ev.stopPropagation(); skipCutin(); }
  }, true);
}
