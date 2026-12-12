// N長1短 online の画面: 対戦中の画面（長所を選ぶ・投票・開票・最終結果）。
// どの画面も { top, main, bar, cue } を返す（render.js が3段に置く）。
//   top  … 上の固定の段（回戦の帯・テーマの行・短所のカード）
// 1台版と同じ役割の部品は js/ui/parts.js（正本は shared/ui/parts.js）で作る（同じ見た目・同じ文・同じ並び）
//   main … 真ん中の段（ここだけスクロールする）
//   bar  … 下の固定の段（その画面で押すボタン。提出した後は「✅ 提出しました」の表示）
//   cue  … 下に続きがあるときの札の種類（hand：手札はあとN枚 / answers：回答はあとN人）

import { S, isHost, me, winnersOf } from "../state.js";
import { esc } from "../util.js";
import { loadHintSeen, saveHintSeen } from "../storage.js";
import { barStatus, busyAttr, cardOf, coachHtml, gameTop, scoreStrip, screenH1, timerHtml } from "./parts.js";
import * as UI from "../ui/parts.js";

// 初回だけのヒント：まだ見ていなければ、この段階のあいだだけ出す（出したらすぐ「見た」と記録するので、次の回からは出ない）。
// × を押したら、その段階のあいだも出さない（actions.js の closeHint）
function hintOn(kind, v) {
  const tag = v.round + "/" + v.status;
  if (S.hintShown[kind] === tag) return true;
  if (S.hintShown[kind] === "closed:" + tag || loadHintSeen(kind)) return false;
  S.hintShown[kind] = tag;
  saveHintSeen(kind);
  return true;
}

const themeName = v => (v.position ? v.position.name : "");

// 今回出せる枚数の上限と、その説明（「あと○回戦あるので、今回は○枚まで」。1台版と同じ文）
export function capOf(v) {
  const n = Number(v.you && v.you.maxPick);
  return n > 0 ? n : Math.max(1, (v.you ? v.you.hand.length : 0) - (Number(v.maxRounds) - Number(v.round)));
}
export function capText(v) {
  const rest = Number(v.maxRounds) - Number(v.round);
  return rest > 0 ? "あと" + rest + "回戦あるので、今回は" + capOf(v) + "枚まで" : "最終回戦なので、今回は手札すべて（" + capOf(v) + "枚）まで";
}

export function viewSelect(v) {
  const p = me();
  const flag = q => q.submitted ? "done" : "thinking";
  const top = gameTop(v, "長所を選ぶ", timerHtml(v.deadline));
  const h1 = screenH1("第" + Number(v.round) + "回戦：長所を選ぶ");
  if (p && p.submitted) {
    const mine = (p.selected || []).map(cardOf);
    return {
      top,
      main: h1 + scoreStrip(v, flag) +
        '<div class="panel center">' +
          (mine.length
            ? '<div class="setting-label">出したカード（' + mine.length + '枚）</div>' + UI.chipList(mine)
            : '<div class="setting-label">パス（出せるカードなし）</div>') +
          '<p class="muted wait-note">ほかの人の提出を待っています</p>' +
        '</div>',
      bar: barStatus("✅ 提出しました（ほかの人を待っています）")
    };
  }
  const hasJoker = S.sel.some(i => v.you.hand[i] && v.you.hand[i].j);
  // 残りの回戦の分を残させる上限（サーバーの rules.js の maxPick() が正。ここは表示と押せない見た目だけ）
  const cap = capOf(v);
  const full = S.sel.length >= cap;
  const usable = v.you.hand.filter(c => !c.contra).length;
  const coach = hintOn("select", v) ? coachHtml("select", UI.hintSelectHtml(themeName(v))) : "";
  const busy = S.pending.select ? ' aria-disabled="true" aria-busy="true"' : '';
  return {
    top,
    cue: "hand",
    main: h1 + coach + scoreStrip(v, flag) +
      UI.handHead("あなたの手札", capText(v)) +
      (usable === 0 ? UI.passNote() : '') +
      UI.handGrid(v.you.hand.map((c, i) => {
        const order = S.sel.indexOf(i);
        const sel = order >= 0;
        // 上限に達したので、選んでいないカードは押せない見た目にする（押すと理由を出す）。矛盾NG も aria-disabled（押すと理由を出す）
        return UI.handCard({ text: c.t, joker: !!c.j, by: c.by, sel, order: order + 1, blocked: !!c.contra, capped: !sel && !c.contra && full },
          ' data-action="toggle-card" data-index="' + i + '"');
      }).join("")) +
      (hasJoker ? UI.jokerPanel({ id: "joker-input", value: S.jokerText, max: 30, inputAttrs: ' data-bind="joker"' }) : ''),
    bar: UI.selectBar({ count: S.sel.length, max: cap, pass: usable === 0, attrs: ' data-action="submit-selection"' + busy })
  };
}

export function viewVote(v) {
  const p = me();
  const voted = p && p.voted;
  const flag = q => q.voted ? "voted" : "voting";
  const top = gameTop(v, "投票", timerHtml(v.deadline));
  const pick = !voted && v.players.some(q => q.id === S.votePick && !q.passed) ? S.votePick : null;
  const coach = !voted && hintOn("vote", v) ? coachHtml("vote", UI.hintVoteHtml("枚数が少ない人の勝ち")) : "";
  // JOKER は投票の段の始めだけきらきらさせる
  const glow = Date.now() < S.jokerUntil;
  const ans = q => ({
    name: q.name,
    self: q.id === v.youId,
    passed: !!q.passed,
    cards: (q.selected || []).map(c => ({ text: c.t, by: c.by, joker: !!c.j, glow: !!c.j && glow })),
    contra: (q.selected || []).some(c => c.contra),
    timedOutHtml: q.timedOut ? '<span class="muted-dark timeout-note">⏱ 時間切れ（' + (q.usedDraft ? '選びかけの下書きを出しました' : 'CPU が代わりに選びました') + '）</span>' : ''
  });
  // パスした人（出せるカードなし）は投票の候補から外す：押せない札で「パス」と出す
  const cards = v.players.map(q => {
    if (q.passed) return UI.votePick(ans(q), { mode: "static" });
    if (voted) {
      const mine = v.you.vote === q.id;
      return UI.votePick(ans(q), { mode: "static", sel: mine, sideHtml: mine ? UI.myVotePill() : "" });
    }
    return UI.votePick(ans(q), { mode: "pick", sel: pick === q.id, attrs: ' data-action="pick-vote" data-pid="' + esc(q.id) + '"' });
  }).join("");
  const target = pick ? v.players.find(q => q.id === pick) : null;
  return {
    top,
    cue: "answers",
    main: screenH1("第" + Number(v.round) + "回戦：投票") +
      coach +
      UI.voteQuestion(themeName(v)) +
      (voted ? '' : UI.voteSub(p ? p.name : "あなた")) +
      UI.voteList(cards, !voted) +
      scoreStrip(v, flag),
    bar: voted
      ? barStatus("✅ 投票しました（ほかの人を待っています）")
      : UI.voteButton(target ? target.name : null, target ? ' data-action="vote" data-pid="' + esc(target.id) + '"' + busyAttr("vote") : "")
  };
}

export function viewTally(v) {
  const t = v.voting;
  const cast = t.votes.filter(x => x.to).length;
  const total = cast || 1;
  const name = id => { const p = v.players.find(q => q.id === id); return p ? p.name : "?"; };
  const p = me();
  const last = Number(v.round) >= Number(v.maxRounds);
  return {
    top: gameTop(v, "開票", timerHtml(v.deadline, "自動で次へ")),
    main: screenH1("第" + Number(v.round) + "回戦：開票結果") +
      UI.summaryBanner(t.summary) +
      UI.tallyPanel("◆ 開票結果（全" + cast + "票）",
        v.players.map(q => {
          const c = Number(t.counts[q.id]) || 0;
          return UI.tallyRow({ name: q.name, count: (q.selected || []).length, votes: c, win: t.winnerId === q.id, pct: Math.round(c / total * 100), cards: (q.selected || []).map(cardOf) });
        }).join("") +
        UI.tallyBreakdown(t.votes.map(x => ({ from: name(x.from), to: x.to ? name(x.to) : null })))),
    bar: p && p.ready
      ? barStatus("✅ 準備できました（ほかの人を待っています）")
      : '<button type="button" class="btn primary bar-main" data-action="ready"' + busyAttr("ready") + '>' +
          (last ? '最終結果を見る' : '第' + (Number(v.round) + 1) + '回戦へ進む（残り' + (Number(v.maxRounds) - Number(v.round)) + '回戦）') + '</button>'
  };
}

// 同点は同じ順位（1位・1位・3位）
function rankOf(r, x) { return 1 + r.filter(y => Number(y.score) > Number(x.score)).length; }

// 𝕏 に投稿する文。ほかの人の名前は載せず、自分の結果だけ
function shareText(v) {
  const r = v.ranking || [];
  const mine = r.find(x => x.id === v.youId);
  const rank = mine ? rankOf(r, mine) : 0;
  const result = !mine ? "遊びました"
    : rank === 1 ? "総合優勝しました！（" + Number(mine.score) + "pt）"
    : r.length + "人中 " + rank + "位でした（" + Number(mine.score) + "pt）";
  return "【N長1短 online】3回戦で" + result + "\nテーマ：" + (v.position ? v.position.name : "") + "\n#N長1短ゲーム\n" + location.origin + location.pathname;
}

export function viewFinal(v) {
  const r = v.ranking || [];
  const tops = winnersOf(r);
  const max = tops.length ? tops[0].score : 0;
  const host = isHost();
  const again = v.mode === "room"
    ? (host
      ? '<button type="button" class="btn primary bar-main" data-action="start-game"' + busyAttr("start") + '>もう一度（同じ部屋で）</button>'
      : '<p class="bar-status bar-status--sub">もう一度遊ぶかはホストが決めます</p>')
    : '<button type="button" class="btn primary bar-main" data-action="start-match">もう一度ランダムマッチ</button>';
  return {
    top: gameTop(v, "全回戦が終わりました", "", false),
    main: screenH1("最終結果") +
      UI.finalBanner(tops.map(x => x.name).join("・")) +
      UI.rankGrid(r.map(x => ({ rank: rankOf(r, x), name: x.name, you: x.id === v.youId, score: x.score, top: x.score === max }))) +
      UI.leftoverPanel(v.players.map(q => ({ name: q.name, cards: (q.leftover || []).map(cardOf) }))) +
      '<div class="final-actions"><button type="button" class="btn" data-action="back-to-title">タイトルに戻る</button></div>',
    bar: UI.shareLink(shareText(v)) + again
  };
}
