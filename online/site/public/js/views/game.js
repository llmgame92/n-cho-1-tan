// N長1短 online の画面: 対戦中の画面（長所を選ぶ・投票・開票・最終結果）。

import { S, isHost, me, winnersOf } from "../state.js";
import { esc } from "../util.js";
import { busyAttr, byTag, chipHtml, flawsHtml, positionBanner, presCard, scoreStrip, screenH1, timerHtml } from "./parts.js";

export function viewSelect(v) {
  const p = me();
  const rem = Number(v.maxRounds) - Number(v.round) + 1;
  const flag = q => q.submitted ? '<span class="ok-mark">✓</span>' : '<span class="muted">考え中</span>';
  const h1 = screenH1("第" + Number(v.round) + "回戦：長所を選ぶ");
  if (p && p.submitted) {
    return (
      h1 + positionBanner(v.position) + scoreStrip(v, flag) + flawsHtml(v) +
      '<div class="panel center">' +
        '<div class="done-title">✅ 提出しました</div>' +
        '<div class="chip-list center">' + (p.selected || []).map(chipHtml).join("") + '</div>' +
        '<p class="muted wait-note">ほかの人の提出を待っています</p>' + timerHtml(v.deadline) +
      '</div>'
    );
  }
  const hasJoker = S.sel.some(i => v.you.hand[i] && v.you.hand[i].j);
  return (
    h1 + positionBanner(v.position) + scoreStrip(v, flag) + flawsHtml(v) +
    '<div class="panel panel-bar">' +
      '<div><strong>あなたの手札</strong> <span class="muted">（残り' + rem + '回戦で配分）</span></div>' +
      timerHtml(v.deadline) +
    '</div>' +
    '<div class="hand-grid">' +
      v.you.hand.map((c, i) => {
        const order = S.sel.indexOf(i);
        const sel = order >= 0;
        return (
          // 矛盾NG のカードは aria-disabled（押すと選べない理由を出すため、disabled にはしない）
          '<button type="button" class="card-btn ' + (c.j ? 'joker ' : '') + (sel ? 'selected ' : '') + (c.contra ? 'blocked' : '') + '"' +
            (c.contra ? ' aria-disabled="true"' : ' aria-pressed="' + sel + '"') + ' data-action="toggle-card" data-index="' + i + '">' +
            '<div class="card-top"><span>' + (c.j ? '👑 JOKER' : '長所') + '</span>' + (sel ? '<span class="order-badge">' + (order + 1) + '</span>' : '') + '</div>' +
            '<div class="card-text">' + (c.j ? '自由入力の切り札' : esc(c.t)) + '</div>' +
            byTag(c.by) +
            (c.contra ? '<span class="contra-stamp">矛盾NG</span>' : '') +
          '</button>'
        );
      }).join("") +
    '</div>' +
    (hasJoker ? (
      '<div class="panel joker-panel">' +
        '<div class="joker-head">' +
          // 読み上げの名前は見えるラベルの文そのもの（WCAG 2.5.3 Label in Name。aria-label で上書きしない）
          '<label class="setting-label m-0" for="joker-input">👑 JOKER：オリジナル長所を入力（30文字まで）</label>' +
          '<button type="button" class="btn subtle" data-action="summon-joker">🎲 切り札アイデアを召喚</button>' +
        '</div>' +
        '<input id="joker-input" type="text" maxlength="30" value="' + esc(S.jokerText) + '" data-bind="joker" placeholder="例：短所すら愛嬌に見える圧倒的な人柄" />' +
      '</div>'
    ) : '')
  );
}

export function viewVote(v) {
  const p = me();
  const voted = p && p.voted;
  const flag = q => q.voted ? '<span class="ok-mark">投票済</span>' : '<span class="muted">投票中</span>';
  return (
    screenH1("第" + Number(v.round) + "回戦：投票") + positionBanner(v.position) + scoreStrip(v, flag) + flawsHtml(v) +
    '<div class="panel panel-bar">' +
      '<span>' + (voted ? '✅ 投票しました。ほかの人を待っています' : '一番「これなら許せる」と思う回答に1票（自分にも入れられます）') + '</span>' +
      timerHtml(v.deadline) +
    '</div>' +
    '<div class="pres-grid">' +
      v.players.map(q => (
        '<div class="pres-card ' + (!voted ? 'votable' : '') + (v.you.vote === q.id ? ' my-vote' : '') + '"' + (!voted ? ' data-action="vote" data-pid="' + esc(q.id) + '"' : '') + '>' +
          presCard(q, v, !voted
            ? '<button type="button" class="btn primary block mt-8" data-action="vote" data-pid="' + esc(q.id) + '"' + busyAttr("vote") + '>' + esc(q.name) + ' に投票する</button>'
            : (v.you.vote === q.id ? '<div class="pill gold-mini mt-8">あなたの1票</div>' : '')) +
        '</div>'
      )).join("") +
    '</div>'
  );
}

export function viewTally(v) {
  const t = v.voting;
  const cast = t.votes.filter(x => x.to).length;
  const total = cast || 1;
  const name = id => { const p = v.players.find(q => q.id === id); return p ? p.name : "?"; };
  const p = me();
  return (
    screenH1("第" + Number(v.round) + "回戦：開票結果") + positionBanner(v.position) + flawsHtml(v) +
    '<div class="brass-banner">' + esc(t.summary) + '</div>' +
    '<div class="panel">' +
      '<h2 class="tally-title">◆ 開票結果（全' + cast + '票）</h2>' +
      v.players.map(q => {
        const c = Number(t.counts[q.id]) || 0;
        const win = t.winnerId === q.id;
        return (
          '<div class="tally-row' + (win ? ' win' : '') + '">' +
            '<div class="tally-head">' +
              '<span>' + (win ? '👑 ' : '') + '<strong>' + esc(q.name) + '</strong> <span class="muted">（' + (q.selected || []).length + '枚）</span></span>' +
              '<strong class="gold-text">' + c + '票</strong>' +
            '</div>' +
            '<div class="bar-track"><div class="bar-fill" data-pct="' + Math.round(c / total * 100) + '"></div></div>' +
            '<div class="chip-list mt-6">' + (q.selected || []).map(chipHtml).join("") + '</div>' +
          '</div>'
        );
      }).join("") +
      '<div class="tally-votes">' +
        '<div class="setting-label">投票内訳</div>' +
        '<div class="vote-list">' +
          t.votes.map(x => '<div class="vote-item">' + esc(name(x.from)) + ' → ' + (x.to ? '<strong class="gold-text">' + esc(name(x.to)) + '</strong>' : '<span class="muted">棄権（時間切れ）</span>') + '</div>').join("") +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="panel center">' +
      (p && p.ready
        ? '<p class="muted mb-6">ほかの人を待っています</p>'
        : '<button type="button" class="btn primary block" data-action="ready"' + busyAttr("ready") + '>' + (Number(v.round) < Number(v.maxRounds) ? '第' + (Number(v.round) + 1) + '回戦へ進む' : '最終結果を見る') + '</button>') +
      '<div class="mt-8">' + timerHtml(v.deadline, "自動で進むまで") + '</div>' +
    '</div>'
  );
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
  return "【N長1短 online】3回戦で" + result + "\nポジション：" + (v.position ? v.position.name : "") + "\n#N長1短ゲーム\n" + location.origin + location.pathname;
}

export function viewFinal(v) {
  const r = v.ranking || [];
  const tops = winnersOf(r);
  const max = tops.length ? tops[0].score : 0;
  const winners = tops.map(x => x.name).join("・");
  const host = isHost();
  const text = shareText(v);
  return (
    screenH1("最終結果") + positionBanner(v.position) +
    '<div class="brass-banner brass-final">👑 総合優勝：' + esc(winners) + ' 👑</div>' +
    '<div class="panel">' +
      '<div class="rank-grid">' +
        r.map(x => (
          '<div class="pres-card rank-card ' + (x.score === max ? 'winner-glow' : '') + '">' +
            '<div class="muted-dark rank-pos">' + (x.score === max ? '👑 ' : '') + rankOf(r, x) + '位</div>' +
            '<div class="rank-name">' + esc(x.name) + (x.id === v.youId ? '（あなた）' : '') + '</div>' +
            '<div class="rank-score">' + Number(x.score) + 'pt</div>' +
          '</div>'
        )).join("") +
      '</div>' +
    '</div>' +
    '<div class="panel">' +
      '<h2 class="leftover-title">◆ 余った手札で誕生した謎の人物像</h2>' +
      '<div class="pres-grid flush">' +
        v.players.map(p => (
          '<div class="pres-card leftover-card">' +
            '<div class="leftover-name">' + esc(p.name) + ' の余り手札（' + (p.leftover || []).length + '枚）</div>' +
            ((p.leftover || []).length === 0
              ? '<div class="muted-dark">すべて使い切りました！</div>'
              : '<div class="chip-list">' + p.leftover.map(c => '<span class="chip ' + (c.j ? 'joker' : '') + '">' + (c.j ? '👑 未使用JOKER' : esc(c.t)) + '</span>').join("") + '</div>') +
          '</div>'
        )).join("") +
      '</div>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="btn-grid">' +
        '<a class="btn primary" target="_blank" rel="noopener noreferrer" href="https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '">𝕏 に結果を投稿</a>' +
        (v.mode === "room"
          ? (host ? '<button type="button" class="btn navy" data-action="start-game">もう一度（同じ部屋で）</button>' : '<span class="muted self-center">もう一度遊ぶかはホストが決めます</span>')
          : '<button type="button" class="btn navy" data-action="start-match">もう一度ランダムマッチ</button>') +
        '<button type="button" class="btn" data-action="back-to-title">タイトルに戻る</button>' +
      '</div>' +
    '</div>'
  );
}
