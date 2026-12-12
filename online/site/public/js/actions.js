// N長1短 online の画面: 部屋の中での操作（ボタンから呼ばれ、サーバーへ1つのメッセージを送る）。

import { S } from "./state.js";
import { copyText, showToast } from "./util.js";
import { send } from "./net.js";
import { render } from "./render.js";

// ---------------------------------------------------------------------------
// 操作
// ---------------------------------------------------------------------------
export function me() { return S.view && S.view.players.find(p => p.id === S.view.youId); }
export function isHost() { return S.view && S.view.hostId === S.view.youId; }

export function setSetting(key, value) { SFX.select(); send({ type: "settings", [key]: value }); }
export function loadDeck() {
  const raw = ((document.getElementById("deck-input") || {}).value || "").trim();
  if (!raw) { SFX.buzzer(); showToast("共有デッキの URL かコードを貼り付けてください"); return; }
  SFX.submit();
  if (send({ type: "deck", code: raw })) { S.deckInput = ""; }
}
export function resetDeck() { SFX.deselect(); send({ type: "deck", code: "" }); }
export function addCpu() { SFX.select(); send({ type: "addCpu" }); }
export function kick(pid) { SFX.deselect(); send({ type: "kick", pid }); }
export function startGame() { SFX.submit(); send({ type: "start" }); }

function inviteUrl() { return location.origin + location.pathname + "?r=" + S.code; }
export function copyInvite() {
  const url = inviteUrl();
  if (navigator.share) {
    navigator.share({ title: "N長1短 online", text: "N長1短 で対戦しよう！ 部屋コード " + S.code, url }).catch(() => {});
    return;
  }
  copyText(url, "招待 URL をコピーしました");
}

export function setCustomKind(i, kind) { S.custom[i].kind = kind; SFX.select(); render(); }
export function submitCustom(skip) {
  const cards = skip ? [] : S.custom.filter(c => c.text.trim()).map(c => ({ kind: c.kind, text: c.text.trim() }));
  SFX.submit();
  send({ type: "custom", cards });
}

export function toggleCard(i) {
  const v = S.view;
  const p = me();
  if (!v || v.status !== "select" || !p || p.submitted) return;
  const c = v.you.hand[i];
  if (!c) return;
  if (c.contra) { SFX.buzzer(); showToast("短所と矛盾するため選べません"); return; }
  const pos = S.sel.indexOf(i);
  if (pos >= 0) { S.sel.splice(pos, 1); SFX.deselect(); }
  else {
    S.sel.push(i);
    if (c.j) { SFX.joker(); FX.sparkleJoker(); } else SFX.select();
  }
  render();
}

const JOKER_IDEAS = [
  "短所すら愛嬌に見える圧倒的な人柄", "どんな失敗も笑いに変える天性の明るさ",
  "困った時に必ず一番に駆けつけて助けてくれる", "一緒にいるだけで不思議と毎日が楽しくなる",
  "初対面で誰からも好かれる無敵のオーラ", "圧倒的な実績で周囲の誰も文句を言えない"
];
export function summonJoker() {
  S.jokerText = JOKER_IDEAS[Math.floor(Math.random() * JOKER_IDEAS.length)];
  SFX.joker();
  render();
}

export function submitSelection() {
  const v = S.view;
  const usable = v.you.hand.filter(c => !c.contra).length;
  if (usable > 0 && S.sel.length === 0) { SFX.buzzer(); showToast("長所カードを1枚以上選んでください"); return; }
  if (S.sel.some(i => v.you.hand[i] && v.you.hand[i].j) && !S.jokerText.trim()) { SFX.buzzer(); showToast("JOKER の長所を入力してください"); return; }
  SFX.submit();
  send({ type: "select", indices: S.sel.slice(), jokerText: S.jokerText });
}

export function vote(pid) { SFX.vote(); send({ type: "vote", target: pid }); }
export function ready() { SFX.select(); send({ type: "ready" }); }
