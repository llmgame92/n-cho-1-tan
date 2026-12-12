// N長1短 online の画面: 部屋の中での操作。ボタンから呼ばれ、サーバーへ1つのメッセージを送るか、入力中の状態を変える。
// 呼び出し元は events.js（data-action の委譲）。値はここで決まった形に直してから送る。

import { S, flawRoom, inviteUrl, me } from "./state.js";
import { copyText, showToast } from "./util.js";
import { SFX } from "./sfx.js";
import { capOf, capText } from "./views/game.js";
import * as net from "./net.js";
import { render } from "./render.js";
import { keepDraft } from "./draft.js";
import { saveHintSeen } from "./storage.js";

function send(obj) {
  if (net.send(obj)) return true;
  showToast("接続が切れています。再接続中…");
  return false;
}

// 二度押しを防ぐ：送ったら、結果の state（または error）が届くまで同じ操作のボタンを押せなくする（views は S.pending を見る）。
// サーバーが何も返さなかったときのために、PENDING_MS で解く
const PENDING_MS = 6000;
function sendOnce(key, obj) {
  if (S.pending[key]) return false;
  if (!send(obj)) return false;
  const at = Date.now();
  S.pending[key] = at;
  render();
  setTimeout(() => { if (S.pending[key] === at) { delete S.pending[key]; render(); } }, PENDING_MS);
  return true;
}

// サーバーが作った参加者 ID（p / c と英数字）だけを通す
function validPid(pid) {
  return typeof pid === "string" && /^[pc][a-z0-9]{1,16}$/.test(pid) && !!S.view && S.view.players.some(p => p.id === pid);
}

export function setSetting(key, raw) {
  let value;
  if (key === "rule" && (raw === "normal" || raw === "blackjack")) value = raw;
  else if (key === "joker" && (raw === "true" || raw === "false")) value = raw === "true";
  else if (key === "selectSec" && [60, 90, 120].includes(Number(raw))) value = Number(raw);
  else return;
  SFX.select();
  sendOnce("settings", { type: "settings", [key]: value });
}
export function loadDeck() {
  const raw = String(S.deckInput || "").trim();
  if (!raw) { SFX.buzzer(); showToast("共有デッキの URL かコードを貼り付けてください"); return; }
  SFX.submit();
  // 入力欄は、読み込めた（state の deck が共有デッキになった）ときに空にする。失敗したら貼った URL を残す（session.js）
  if (sendOnce("deck", { type: "deck", code: raw })) S.deckSent = raw;
}
export function resetDeck() { SFX.deselect(); sendOnce("deck", { type: "deck", code: "" }); }
export function addCpu() { SFX.select(); sendOnce("addCpu", { type: "addCpu" }); }
export function kick(pid) { if (!validPid(pid)) return; SFX.deselect(); sendOnce("kick:" + pid, { type: "kick", pid }); }
export function toggleLock() { if (!S.view) return; SFX.select(); sendOnce("lock", { type: "lock", on: !S.view.locked }); }
export function startGame() { SFX.submit(); sendOnce("start", { type: "start" }); }

export function copyInvite() {
  const url = inviteUrl();
  if (navigator.share) {
    navigator.share({ title: "N長1短 online", text: "N長1短 で対戦しよう！ 部屋コード " + S.code, url }).catch(() => {});
    return;
  }
  copyText(url, "招待 URL をコピーしました", "invite-url");
}
export function copyCode() { copyText(S.code || "", "部屋コードをコピーしました", "invite-code"); }

export function setCustomKind(i, kind) {
  if (!S.custom[i] || (kind !== "strength" && kind !== "flaw")) return;
  // 短所の枠が残っていないときは短所にしない（全員で customFlawLimit 枚まで。views/room.js）
  if (kind === "flaw" && S.custom[i].kind !== "flaw" && S.view && flawRoom(S.view) <= 0) { SFX.buzzer(); showToast("短所はもう入れられません（全員で" + (Number(S.view.customFlawLimit) || 0) + "枚まで）"); return; }
  S.custom[i].kind = kind;
  SFX.select();
  keepDraft();
  render();
}
export function submitCustom(skip) {
  const cards = skip ? [] : S.custom.filter(c => c.text.trim()).map(c => ({ kind: c.kind, text: c.text.trim() }));
  if (!skip && cards.length === 0) { SFX.buzzer(); showToast("カードを1枚以上入れるか、「入れずに進む」を押してください"); return; }
  SFX.submit();
  sendOnce("custom", { type: "custom", cards });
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
  else if (S.sel.length >= capOf(v)) { SFX.buzzer(); showToast(capText(v)); return; }   // 残りの回戦の分は残す（上限はサーバーが正）
  else {
    S.sel.push(i);
    // JOKER も普通のカードと同じ音にして、きらきらも出さない（同じ部屋の人に JOKER を選んだと分かってしまうため。
    // JOKER の音と演出は、投票の段で全員の回答が並んだときに出す：session.js の playPhaseFx）
    SFX.select();
  }
  keepDraft();
  render();
}

// JOKER の文の例。サーバーの CPU も同じ一覧を使う（core/src/data.js の JOKER_IDEAS。統合後は shared/ から写す）
const JOKER_IDEAS = [
  "短所すら愛嬌に見える圧倒的な人柄", "どんな失敗も笑いに変える天性の明るさ",
  "困った時に必ず一番に駆けつけて助けてくれる", "一緒にいるだけで不思議と毎日が楽しくなる",
  "初対面で誰からも好かれる無敵のオーラ", "圧倒的な実績で周囲の誰も文句を言えない"
];
export function summonJoker() {
  S.jokerText = JOKER_IDEAS[Math.floor(Math.random() * JOKER_IDEAS.length)];
  SFX.select();   // JOKER の音は投票の段まで出さない（toggleCard と同じ理由）
  keepDraft();
  render();
}

export function submitSelection() {
  const v = S.view;
  if (!v || !v.you) return;
  const usable = v.you.hand.filter(c => !c.contra).length;
  if (usable > 0 && S.sel.length === 0) { SFX.buzzer(); showToast("長所カードを1枚以上選んでください"); return; }
  if (S.sel.some(i => v.you.hand[i] && v.you.hand[i].j) && !S.jokerText.trim()) { SFX.buzzer(); showToast("JOKER の長所を入力してください"); return; }
  SFX.submit();
  sendOnce("select", { type: "select", indices: S.sel.slice(), jokerText: S.jokerText });
}

// 投票：回答をタップして選ぶ（もう一度押すと外す）→ 下の固定のボタン「〇〇 に投票する」で送る
export function pickVote(pid) {
  const v = S.view;
  const p = me();
  if (!v || v.status !== "vote" || !p || p.voted || !validPid(pid)) return;
  if (S.votePick === pid) { S.votePick = null; SFX.deselect(); }
  else { S.votePick = pid; SFX.select(); }
  render();
}

// 初回だけのヒントの ×（その段階のあいだも出さない。「見た」はもう記録してある：views/game.js の hintOn）
export function closeHint(kind) {
  if ((kind !== "select" && kind !== "vote") || !S.view) return;
  S.hintShown[kind] = "closed:" + S.view.round + "/" + S.view.status;
  saveHintSeen(kind);
  SFX.deselect();
  render();
}

export function vote(pid) { if (!validPid(pid) || S.pending.vote) return; SFX.vote(); sendOnce("vote", { type: "vote", target: pid }); }
export function ready() { SFX.select(); sendOnce("ready", { type: "ready" }); }

export function toggleSound() {
  SFX.enabled = !SFX.enabled;
  if (SFX.enabled) SFX.select();
  render();
}
