// N長1短 online の画面: 画面の状態（S）と、そこから読み取るだけの関数。
// ゲームの本当の状態はサーバーが持ち、ここは表示と入力中の内容だけ。通信の接続そのものは net.js が持つ。

import { loadName } from "./storage.js";

// 自作カードの入力欄の初期値（長所・長所・短所）
export function blankCustom() {
  return [{ kind: "strength", text: "" }, { kind: "strength", text: "" }, { kind: "flaw", text: "" }];
}

export const S = {
  screen: "title",          // title | queue | room | down
  down: null,               // { limited: bool } つながらない理由
  name: loadName(),
  joinCode: "",
  code: null,               // いま入っている（入ろうとしている）部屋のコード
  view: null,               // サーバーから届いた最新の state
  offset: 0,                // サーバー時刻 - 手元の時刻
  queue: null,              // ランダムマッチの待ち状況 { waiting, startAt }
  sel: [],                  // 選んでいる手札の番号（選んだ順）
  jokerText: "",
  custom: blankCustom(),
  deckInput: "",            // 共有デッキの入力欄
  lastStatus: null,
  lastRound: 0,
  codeError: "",            // 部屋コードの入力の誤り（タイトルの入力欄の下に出す）
  connState: "ok",          // ok | connecting | reconnecting | replaced（別のタブで開いた）| failed（4009）
  reconn: { tries: 0, nextAt: 0, reason: null },   // つなぎ直しの回数・次に試す時刻・帯の文言（null | offline | limited | server）
  pending: {},              // 送ったが、まだ結果の state が来ていない操作（二度押しを防ぐ。actions.js）
  busy: {},                 // HTTP で待っている操作（部屋を作る）
  deckSent: null,           // 読み込みを頼んだ共有デッキ（読み込めたら入力欄を空にする。失敗したら残す）
  barsShown: "",            // 開票バーを伸ばした回（"回/段階"。描き直しで伸び直さない）
  revealHold: 0,            // N長2短：短所②をめくる演出を見せている回（そのあいだ上の段の短所②は裏のまま。views/parts.js の gameTop）
  jokerUntil: 0,            // 投票の段で JOKER の回答をきらきらさせる期限（手元の時刻）
  votePick: null,           // 投票で選んでいる回答（参加者 ID）。下の「〇〇 に投票する」で送る
  hintShown: {},            // 初回だけのヒントを出している段階（{select: "回/段階", vote: …}。その段階のあいだは出し続ける）
  cameByInvite: false,      // 招待 URL（?r=）から開いた（遊び方ガイドは、名前を入れて部屋に入った後に1回出す）
  composing: false,         // 日本語の変換中は描き直さない
  renderPending: false
};

export function me() { return S.view ? S.view.players.find(p => p.id === S.view.youId) || null : null; }
export function isHost() { return !!S.view && S.view.hostId === S.view.youId; }
// 入力中の短所（文を書いたもの）の数
export function countFlaws() { return S.custom.filter(c => c.kind === "flaw" && c.text.trim()).length; }
// 自分があと何枚、短所を入れられるか（サーバーの you.customFlawsLeft から入力中の分を引く。負なら入れすぎ）
export function flawRoom(v) {
  const left = v.you && Number.isFinite(v.you.customFlawsLeft) ? v.you.customFlawsLeft : Number(v.customFlawLimit) || 0;
  return left - countFlaws();
}

// 招待 URL（このサーバーのトップに ?r=<部屋コード>）
export function inviteUrl() { return location.origin + location.pathname + "?r=" + S.code; }
export function serverNow() { return Date.now() + S.offset; }
// 締め切りまでの秒数。introUntil（段階の始めの演出が終わる時刻）より前は、その時刻から数える（演出のあいだ時計を進めない。サーバーも同じ分を締め切りに足している）
export function secondsLeft(deadline, introUntil = 0) {
  if (!deadline) return null;
  const from = Math.max(serverNow(), Number(introUntil) || 0);
  return Math.max(0, Math.ceil((deadline - from) / 1000));
}

// 最終結果の優勝者（同点なら全員）。ranking はサーバーが点数の高い順に並べたもの。
export function winnersOf(ranking) {
  const r = ranking || [];
  if (!r.length) return [];
  const max = Math.max(...r.map(x => x.score));
  return r.filter(x => x.score === max);
}
