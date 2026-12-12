// N長1短 online の画面: 遊び方ガイド（絵つきの紙芝居4枚。index.html の <dialog id="guide-modal">）。
// 開く場所：タイトルの入口・上の帯の「🔰 遊び方」。初めて開いた人には自動で1回だけ出す（main.js・session.js）。
// 「戻る」「次へ」（最後は「はじめる」）は枠の下に固定。×・枠の外・Esc でいつでも閉じられる。
// 閉じたら「見た」と記録して（storage.js の n1on.guide.seen）、二度と自動では出さない。
// 最後の1枚の「くわしいルール」で、今までのルールの文（<dialog id="rule-modal">）を開く。

import { SFX } from "./sfx.js";
import { findByKey, focusQuietly, keyOf } from "./focus.js";
import { loadGuideSeen, saveGuideSeen } from "./storage.js";
import { openRuleModal } from "./modal.js";

// 文は1枚2行まで。絵は CSS の部品で描く（画像は使わない）
const STEPS = [
  {
    title: "テーマと「短所」が出る",
    ill: '<span class="theme-chip">🤝 テーマ：友達</span><div class="mini-card flaw"><span class="k">短所</span>首が臭う</div>',
    text: ['毎回、<strong>テーマ</strong>（例：友達）と強烈な<strong>短所</strong>が1枚出ます。この短所の人を「テーマとして」許せるかがお題です。', '対戦は<strong>全3回戦</strong>。手札10枚を3回戦で使い切り、多く勝った人が優勝です。']
  },
  {
    title: "「これなら許せる」長所を選ぶ",
    ill: '<div class="mini-card flaw"><span class="k">短所</span>首が臭う</div><span class="plus" aria-hidden="true">＋</span>' +
      '<div class="mini-card"><span class="k">長所</span>年収10億</div><div class="mini-card"><span class="k">長所</span>強運</div>',
    text: ['テーマ（例：<strong>友達</strong>）として、この短所の人を許せるようになる長所を、手札から選びます。', '<strong>少ない枚数ほど強い。</strong>手札10枚を3回戦で使い切るので、あと○回戦あるぶんは残します。出し惜しみも作戦です。']
  },
  {
    title: "一番許せる人に投票",
    ill: '<div class="mini-card ans"><span class="k">ホスト</span>年収10億</div><div class="mini-card ans on"><span class="k">ゲスト</span>強運</div><div class="mini-card ans"><span class="k">CPU A</span>国民的スター</div>',
    text: ['全員の回答を見て、一番許せる人に1票。<strong>自分にも入れられます。</strong>', '同票なら、出した枚数が少ない人の勝ちです。']
  },
  {
    title: "自作カードを入れられる",
    ill: '<div class="rule3"><span class="f">長所</span><span>2</span><span>3</span></div>',
    text: ['対戦の前に、自分で考えた長所・短所を<strong>1人3枚まで</strong>入れられます（入れなくてもOK）。', '長所は誰かの手札に、短所はどこかの回のお題に入ります。'],
    more: true
  }
];

let step = 0;
let openerKey = null;

function dialog() { return document.getElementById("guide-modal"); }

function draw() {
  const d = dialog();
  if (!d) return;
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  d.querySelector("#guide-step").textContent = "STEP " + (step + 1) + " / " + STEPS.length;
  d.querySelector("#guide-body").innerHTML =
    '<h2 class="guide-title" id="guide-title">' + s.title + '</h2>' +
    '<div class="guide-ill" aria-hidden="true">' + s.ill + '</div>' +
    s.text.map(t => '<p class="guide-text">' + t + '</p>').join("") +
    (s.more ? '<button type="button" class="btn subtle guide-more" data-action="guide-rules">📖 くわしいルール</button>' : '');
  d.querySelector("#guide-dots").innerHTML = STEPS.map((_, i) => '<i class="' + (i === step ? 'on' : '') + '"></i>').join("");
  const prev = d.querySelector("[data-action=guide-prev]");
  prev.disabled = step === 0;
  d.querySelector("[data-action=guide-next]").textContent = last ? "はじめる" : "次へ";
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
}

export function guidePrev() {
  if (step <= 0) return;
  step--;
  SFX.deselect();
  draw();
  // 「戻る」が押せなくなった（最初の1枚）ときは「次へ」へフォーカスを移す
  if (step === 0) focusQuietly(dialog().querySelector("[data-action=guide-next]"));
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
  // 枠の外（背景）を押したら閉じる。枠の内側の余白を押したときは閉じない
  d.addEventListener("click", ev => {
    if (ev.target !== d) return;
    const r = d.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) closeGuide();
  });
  // 閉じた（×・はじめる・Esc・背景のどれでも）：「見た」と記録して、開いたボタンへフォーカスを戻す
  d.addEventListener("close", () => {
    saveGuideSeen();   // Esc で閉じたとき（closeGuide を通らない）
    SFX.deselect();
    const el = findByKey(openerKey);
    openerKey = null;
    if (el) focusQuietly(el);
  });
}
