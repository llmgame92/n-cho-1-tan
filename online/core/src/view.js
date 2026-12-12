// 各参加者へ送る state を作る。サーバーの状態から「その人が見てよいものだけ」を取り出す、秘密を出さない境界。
// state を送るのは room.js の broadcast() だけで、必ずここを通す。返すものは下の一覧のとおりで、ほかの項目は足さない。
//
// 渡さないもの
//   ・合言葉（token）・外した人の一覧（banned）・これから出す短所の山（flawDeck）・共有デッキのカードの中身（枚数だけ）
//   ・他人の手札（枚数も渡さない。出した枚数が投票の前に分かってしまうため）・他人の自作カード・他人の下書き（draft）
//   ・他人が出したカード：投票（vote）の段階まで。それまでは「出したか」（submitted）だけ
//   ・伏せた2枚目の短所：めくられるまで。それまでは「あるか」（hasHidden）だけ
//   ・誰が誰に投票したか：開票（tally）の段階から。投票中は「投票したか」（voted）だけ
// 余り手札（leftover）は最後（final）だけ全員に見せる。
import { VERSION } from "./appid.js";
import { TIMING } from "./limits.js";
import { activeFlaws, isContradicting, deckCards, deckShortage, customFlawLimit, customFlawsLeft, maxPick, restRounds } from "./rules.js";

const card = (c, flaws) => ({ t: c.t, by: c.by, j: c.j, contra: !c.j && isContradicting(c.t, flaws) });

function draftView(d) {
  if (!d) return null;
  if (Array.isArray(d.cards)) return { cards: d.cards.map(c => ({ kind: c.kind, text: c.t })) };
  return { indices: d.indices.slice(), jokerText: d.jokerText };
}

// st：部屋の状態 / pid：受け取る人 / connected：いまつながっている人の ID の集合 / now：サーバーの時刻
export function viewFor(st, pid, connected, now, timing = TIMING) {
  const me = st.players.find(p => p.id === pid) || null;
  const flaws = activeFlaws(st);
  const showSelections = st.status === "vote" || st.status === "tally" || st.status === "final";
  const showVotes = st.status === "tally" || st.status === "final";
  const deck = deckCards(st);
  return {
    type: "state",
    version: VERSION,
    now,
    code: st.code,
    mode: st.mode,
    status: st.status,
    hostId: st.hostId,
    locked: !!st.locked, // ホストが鍵をかけている（新しい人は入れない）
    youId: pid,
    settings: {
      rule: st.settings.rule,
      joker: st.settings.joker,
      selectSec: st.settings.selectSec,
      voteSec: st.settings.voteSec,
      rounds: st.settings.rounds
    },
    round: st.round,
    maxRounds: st.settings.rounds,
    deadline: st.deadline,
    // 段階の始めの演出（カットイン・めくる演出）が終わる時刻と、演出の長さ。画面はこの時刻まで時計を止め、この長さで演出を出す
    introUntil: Number(st.introUntil) || 0,
    cutinMs: { theme: timing.themeCutinMs, round: timing.roundCutinMs, reveal: timing.revealMs },
    position: st.position,
    flaws: {
      visible: st.flaws.visible,
      visibleBy: st.flaws.visibleBy || null,
      hasHidden: !!st.flaws.hidden,
      hidden: st.flaws.revealed ? st.flaws.hidden : null,
      hiddenBy: st.flaws.revealed ? (st.flaws.hiddenBy || null) : null
    },
    customFlawLimit: customFlawLimit(st), // 自作の短所を全員で何枚まで入れられるか（= 表に出す短所の数 = 回数）
    players: st.players.map(p => ({
      id: p.id,
      name: p.name,
      isAI: p.isAI,
      connected: p.isAI || connected.has(p.id),
      score: p.score,
      customDone: p.customDone,
      submitted: p.submitted,
      timedOut: p.timedOut,
      usedDraft: !!p.usedDraft, // timedOut のとき、代わりに出したのが本人の下書きなら true（false なら CPU が選んだ）
      voted: !!p.vote,
      ready: p.ready,
      selected: (showSelections || p.id === pid) ? p.selected.map(c => card(c, flaws)) : null,
      passed: showSelections && p.submitted && p.selected.length === 0, // 出せるカードが無くてパスした（投票の候補から外す）
      leftover: st.status === "final" ? p.hand.map(c => ({ t: c.j ? "" : c.t, by: c.by, j: c.j })) : null
    })),
    you: me ? {
      hand: me.hand.map(c => card(c, [st.flaws.visible])),
      custom: me.custom.map(c => ({ kind: c.kind, t: c.t })),
      customFlawsLeft: customFlawsLeft(st, me.id), // 自分があと何枚、自作の短所を入れられるか
      draft: draftView(me.draft),
      maxPick: st.status === "select" ? maxPick(st, me) : null, // 今回出せる枚数の上限（残りの回戦の分は残す）
      restRounds: restRounds(st),                                // 今の回のあとに残る回戦の数
      vote: me.vote
    } : null,
    voting: showVotes && st.voting ? {
      counts: { ...st.voting.counts },
      votes: st.voting.votes.map(v => ({ from: v.from, to: v.to })),
      winnerId: st.voting.winnerId,
      summary: st.voting.summary
    } : null,
    history: st.history.map(h => ({ round: h.round, flaw: h.flaw, hidden: h.hidden, winner: h.winner })),
    deck: {
      shared: !!st.deck,
      flaws: deck.flaws.length,
      strengths: deck.strengths.length,
      shortage: st.status === "lobby" ? deckShortage(st) : ""
    },
    ranking: st.status === "final"
      ? st.players.slice().sort((a, b) => b.score - a.score).map(p => ({ id: p.id, name: p.name, score: p.score }))
      : null
  };
}
