// N長1短 online の画面: 画面の操作の受け口（イベントの委譲）。
// HTML には onclick などを書かず、押せる要素に data-action="<名前>" を付ける。ここで名前から処理を引く。
//   data-action  … click で呼ぶ処理（下の CLICK）。値は data-index / data-pid / data-setting / data-value / data-kind で渡す
//   data-bind    … 入力欄の内容を S へ写す（下の BIND）
//   data-enter   … 入力欄で Enter を押したときに呼ぶ処理（CLICK の名前）
// 委譲するのは document の1か所だけ。HTML から関数を呼ぶ道（window に出した関数）は無い。

import { S } from "./state.js";
import * as A from "./actions.js";
import * as session from "./session.js";
import { closeBanner } from "./banner.js";
import { openRuleModal, closeRuleModal, answerConfirm } from "./modal.js";
import { openGuide, closeGuide, guideNext, guidePrev, guideRules } from "./guide.js";
import { keepDraft } from "./draft.js";
import { render } from "./render.js";

const intIndex = el => { const n = Number(el.dataset.index); return Number.isInteger(n) && n >= 0 && n < 100 ? n : -1; };

const CLICK = {
  "leave": () => session.leaveRoom(),
  "open-rules": () => openRuleModal(),
  "close-rules": () => closeRuleModal(),
  "open-guide": () => openGuide(),
  "close-guide": () => closeGuide(),
  "guide-next": () => guideNext(),
  "guide-prev": () => guidePrev(),
  "guide-rules": () => guideRules(),
  "confirm-yes": () => answerConfirm(true),
  "confirm-no": () => answerConfirm(false),
  "toggle-sound": () => A.toggleSound(),
  "close-banner": () => closeBanner(),
  "start-match": () => session.startMatch(),
  "create-room": () => session.createRoom(),
  "join-room": () => session.joinRoom(),
  "retry-online": () => session.retryOnline(),
  "reconnect-now": () => session.reconnectNow(),
  "back-to-title": () => session.backToTitle(),
  "copy-invite": () => A.copyInvite(),
  "copy-code": () => A.copyCode(),
  "kick": el => A.kick(el.dataset.pid),
  "add-cpu": () => A.addCpu(),
  "set-setting": el => A.setSetting(el.dataset.setting, el.dataset.value),
  "load-deck": () => A.loadDeck(),
  "reset-deck": () => A.resetDeck(),
  "start-game": () => A.startGame(),
  "toggle-lock": () => A.toggleLock(),
  "set-custom-kind": el => A.setCustomKind(intIndex(el), el.dataset.kind),
  "submit-custom": () => A.submitCustom(false),
  "skip-custom": () => A.submitCustom(true),
  "toggle-card": el => A.toggleCard(intIndex(el)),
  "summon-joker": () => A.summonJoker(),
  "submit-selection": () => A.submitSelection(),
  "pick-vote": el => A.pickVote(el.dataset.pid),
  "vote": el => A.vote(el.dataset.pid),
  "close-hint": el => A.closeHint(el.dataset.kind),
  "ready": () => A.ready()
};

const BIND = {
  name: el => { S.name = el.value; },
  joinCode: el => { S.joinCode = el.value; S.codeError = ""; },
  deck: el => { S.deckInput = el.value; },
  joker: el => { S.jokerText = el.value; keepDraft(); },
  // 短所の残り枚数（#flaw-left）と短所のボタンが入力に合わせて変わるので描き直す（フォーカス・選択範囲・変換中は render() が守る）
  custom: el => { const i = intIndex(el); if (S.custom[i]) { S.custom[i].text = el.value; keepDraft(); render(); } }
};

export function initEvents() {
  document.addEventListener("click", ev => {
    const el = ev.target.closest("[data-action]");
    if (!el || el.disabled) return;
    const fn = CLICK[el.dataset.action];
    if (!fn) return;
    fn(el, ev);
  });
  document.addEventListener("input", ev => {
    const el = ev.target.closest("[data-bind]");
    if (!el) return;
    const fn = BIND[el.dataset.bind];
    if (fn) fn(el);
  });
  // 選んでコピーする欄（LAN の http など）：押したら全体を選ぶ
  document.addEventListener("focusin", ev => { if (ev.target.dataset && ev.target.dataset.selectAll) ev.target.select(); });
  document.addEventListener("keydown", ev => {
    if (ev.key !== "Enter" || ev.isComposing || ev.keyCode === 229) return;
    const el = ev.target.closest && ev.target.closest("[data-enter]");
    if (!el) return;
    const fn = CLICK[el.dataset.enter];
    if (!fn) return;
    ev.preventDefault();
    fn(el, ev);
  });
}
