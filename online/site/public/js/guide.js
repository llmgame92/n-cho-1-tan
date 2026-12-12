// N長1短 online の画面: 遊び方ガイド（絵つきの紙芝居4枚。index.html の <dialog id="guide-modal">）。
// 開く場所：タイトルの入口・上の帯の「🔰 遊び方」。初めて開いた人には自動で1回だけ出す（main.js・session.js）。
// 見出し「🔰 遊び方ガイド」と「戻る」「次へ」（最後は「はじめる」）は枠の上下に固定で、中身（#guide-body）だけスクロールする（1台版と同じ部品・同じ枠）。
// ×・枠の外・Esc でいつでも閉じられる。
// 閉じたら「見た」と記録して（storage.js の n1on.guide.seen）、二度と自動では出さない。
// 最後の1枚の「くわしいルール」で、今までのルールの文（<dialog id="rule-modal">）を開く。

import { SFX } from "./sfx.js";
import { findByKey, focusQuietly, keyOf } from "./focus.js";
import { loadGuideSeen, saveGuideSeen } from "./storage.js";
import { openRuleModal } from "./modal.js";
import * as UI from "./ui/parts.js";

// 1・2枚目は1台版と同じ文（js/ui/parts.js の GUIDE_COMMON）。3枚目は題と1行目が同じで、2行目だけこの版の決まり。
// 4枚目はこの版にだけある仕組み（自作カード）
const STEPS = [
  ...UI.GUIDE_COMMON,
  UI.guideVotePage("同票なら、出した枚数が少ない人の勝ち。部屋の全員がそれぞれの端末で選び、投票します。"),
  {
    title: "自作カードを入れられる",
    ill: UI.guideIllSteps(["✍️ 長所・短所", "1人3枚まで", "🎴 山に混ぜる"]),
    text: ["対戦の前に、自分で考えた長所・短所を<strong>1人3枚まで</strong>入れられます（入れなくてもOK）。", "長所は誰かの手札に、短所はどこかの回のお題に入ります。"]
  }
];

let step = 0;
let openerKey = null;

function dialog() { return document.getElementById("guide-modal"); }

function draw() {
  const d = dialog();
  if (!d) return;
  d.querySelector("#guide-body").innerHTML = UI.guideBody(STEPS[step], step, STEPS.length);
  d.querySelector("#guide-body").scrollTop = 0;
  d.querySelector("#guide-foot").innerHTML = UI.guideFoot(step, STEPS.length);
}

export function openGuide() {
  const d = dialog();
  if (!d || d.open) return;
  openerKey = keyOf(document.activeElement);
  step = 0;
  draw();
  SFX.select();
  d.showModal();
  // 最初のフォーカスは「次へ」（読み上げは dialog の名前と見出しから読む）
  const next = d.querySelector("[data-action=guide-next]");
  if (next) focusQuietly(next);
}

// 初めての人に自動で1回だけ（もう見た人・ほかの dialog が開いているときは出さない）
export function openGuideIfFirstTime() {
  if (loadGuideSeen()) return false;
  if (document.querySelector("dialog[open]")) return false;
  openGuide();
  return true;
}

export function closeGuide() {
  const d = dialog();
  // 「見た」はその場で記録する（close イベントは少し後に届くので、すぐ読み込み直されても取りこぼさないように）
  if (d && d.open) { saveGuideSeen(); d.close(); }
}

export function guideNext() {
  if (step >= STEPS.length - 1) { closeGuide(); return; }
  step++;
  SFX.select();
  draw();
  focusQuietly(dialog().querySelector("[data-action=guide-next]"));
}

export function guidePrev() {
  if (step <= 0) return;
  step--;
  SFX.deselect();
  draw();
  // 描き直したボタンへフォーカスを置き直す。「戻る」が押せなくなった（最初の1枚）ときは「次へ」へ
  focusQuietly(dialog().querySelector(step === 0 ? "[data-action=guide-next]" : "[data-action=guide-prev]"));
}

// 最後の1枚の「くわしいルール」：ガイドを閉じてから、ルールの文を開く（閉じたら元の場所へフォーカスを戻す）
export function guideRules() {
  const key = openerKey;
  openerKey = null;   // 閉じたときのフォーカスの戻し（close は後から届く）はしない。ルールの文を閉じたときに戻る
  closeGuide();
  const el = findByKey(key);
  if (el) focusQuietly(el);
  openRuleModal();
}

export function initGuide() {
  const d = dialog();
  if (!d) return;
  // 枠の外（背景）を押したら閉じる。dialog は画面いっぱいの透明な層で、枠（.guide-card）の外を押すと dialog 自身に届く（1台版と同じ）
  d.addEventListener("click", ev => { if (ev.target === d) closeGuide(); });
  // 閉じた（×・はじめる・Esc・背景のどれでも）：「見た」と記録して、開いたボタンへフォーカスを戻す
  d.addEventListener("close", () => {
    saveGuideSeen();   // Esc で閉じたとき（closeGuide を通らない）
    SFX.deselect();
    const el = findByKey(openerKey);
    openerKey = null;
    if (el) focusQuietly(el);
  });
}
