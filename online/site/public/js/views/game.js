// N長1短 online の画面: 対戦中の画面（長所を選ぶ・投票・開票・最終結果）。

import { S } from "../state.js";
import { esc } from "../util.js";
import { isHost, me } from "../actions.js";
import { timerHtml } from "../render.js";
import { byTag, chipHtml, flawsHtml, positionBanner, presCard, scoreStrip } from "./parts.js";

export function viewSelect(v) {
  const p = me();
  const rem = v.maxRounds - v.round + 1;
  const flag = q => q.submitted ? '<span class="ok-mark">✓</span>' : '<span class="muted">考え中</span>';
  if (p && p.submitted) {
    return (
      positionBanner(v.position) + scoreStrip(v, flag) + flawsHtml(v) +
      '<div class="panel" style="text-align:center;">' +
        '<div style="font-weight:900; color:var(--gold-light); margin-bottom:8px;">✅ 提出しました</div>' +
        '<div class="chip-list" style="justify-content:center;">' + (p.selected || []).map(chipHtml).join("") + '</div>' +
        '<p class="muted" style="margin:10px 0 6px;">ほかの人の提出を待っています</p>' + timerHtml(v.deadline) +
      '</div>'
    );
  }
  const hasJoker = S.sel.some(i => v.you.hand[i] && v.you.hand[i].j);
  return (
    positionBanner(v.position) + scoreStrip(v, flag) + flawsHtml(v) +
    '<div class="panel" style="padding:12px 15px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
      '<div><strong>あなたの手札</strong> <span class="muted">（残り' + rem + '回戦で配分）</span></div>' +
      timerHtml(v.deadline) +
    '</div>' +
    '<div class="hand-grid">' +
      v.you.hand.map((c, i) => {
        const order = S.sel.indexOf(i);
        const sel = order >= 0;
        return (
          '<button type="button" class="card-btn ' + (c.j ? 'joker ' : '') + (sel ? 'selected ' : '') + (c.contra ? 'blocked' : '') + '" onclick="toggleCard(' + i + ')">' +
            '<div class="card-top"><span>' + (c.j ? '👑 JOKER' : '長所') + '</span>' + (sel ? '<span class="order-badge">' + (order + 1) + '</span>' : '') + '</div>' +
            '<div class="card-text">' + (c.j ? '自由入力の切り札' : esc(c.t)) + '</div>' +
            byTag(c.by) +
            (c.contra ? '<span class="contra-stamp">矛盾NG</span>' : '') +
          '</button>'
        );
      }).join("") +
    '</div>' +
    (hasJoker ? (
      '<div class="panel" style="border-color:var(--gold); background:rgba(36,21,56,0.86);">' +
        '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">' +
          '<label class="setting-label" for="joker-input" style="margin:0;">👑 JOKER：オリジナル長所を入力</label>' +
          '<button type="button" class="btn subtle" onclick="summonJoker()">🎲 切り札アイデアを召喚</button>' +
        '</div>' +
        '<input id="joker-input" type="text" maxlength="30" value="' + esc(S.jokerText) + '" oninput="S.jokerText=this.value" placeholder="例：短所すら愛嬌に見える圧倒的な人柄" />' +
      '</div>'
    ) : '')
  );
}

export function viewVote(v) {
  const p = me();
  const voted = p && p.voted;
  const flag = q => q.voted ? '<span class="ok-mark">投票済</span>' : '<span class="muted">投票中</span>';
  return (
    positionBanner(v.position) + scoreStrip(v, flag) + flawsHtml(v) +
    '<div class="panel" style="padding:13px 16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
      '<span>' + (voted ? '✅ 投票しました。ほかの人を待っています' : '一番「これなら許せる」と思う回答に1票（自分にも入れられます）') + '</span>' +
      timerHtml(v.deadline) +
    '</div>' +
    '<div class="pres-grid">' +
      v.players.map(q => (
        '<div class="pres-card ' + (!voted ? 'votable' : '') + (v.you.vote === q.id ? ' my-vote' : '') + '"' + (!voted ? ' onclick="vote(\'' + esc(q.id) + '\')"' : '') + '>' +
          presCard(q, v, !voted
            ? '<button type="button" class="btn primary block" style="margin-top:8px;">' + esc(q.name) + ' に投票する</button>'
            : (v.you.vote === q.id ? '<div class="pill gold-mini" style="margin-top:8px;">あなたの1票</div>' : '')) +
        '</div>'
      )).join("") +
    '</div>'
  );
}

export function viewTally(v) {
  const t = v.voting;
  const total = t.votes.filter(x => x.to).length || 1;
  const name = id => { const p = v.players.find(q => q.id === id); return p ? p.name : "?"; };
  const p = me();
  return (
    positionBanner(v.position) + flawsHtml(v) +
    '<div class="brass-banner">' + esc(t.summary) + '</div>' +
    '<div class="panel">' +
      '<h2 style="margin:0 0 14px; font-size:18px; color:var(--gold-light);">◆ 開票結果（全' + t.votes.filter(x => x.to).length + '票）</h2>' +
      v.players.map(q => {
        const c = t.counts[q.id] || 0;
        const win = t.winnerId === q.id;
        return (
          '<div style="margin-bottom:13px; padding:' + (win ? '10px 12px' : '0') + '; border-radius:10px; ' + (win ? 'background:rgba(212,175,55,0.16); border:1.5px solid var(--gold);' : '') + '">' +
            '<div style="display:flex; justify-content:space-between; font-size:14px;">' +
              '<span>' + (win ? '👑 ' : '') + '<strong>' + esc(q.name) + '</strong> <span class="muted">（' + (q.selected || []).length + '枚）</span></span>' +
              '<strong style="color:var(--gold-light);">' + c + '票</strong>' +
            '</div>' +
            '<div class="bar-track"><div class="bar-fill" data-pct="' + Math.round(c / total * 100) + '"></div></div>' +
            '<div class="chip-list" style="margin-top:6px;">' + (q.selected || []).map(chipHtml).join("") + '</div>' +
          '</div>'
        );
      }).join("") +
      '<div style="margin-top:16px; padding-top:12px; border-top:1px solid rgba(212,175,55,0.3);">' +
        '<div class="setting-label" style="margin-bottom:8px;">投票内訳</div>' +
        '<div class="vote-list">' +
          t.votes.map(x => '<div class="vote-item">' + esc(name(x.from)) + ' → ' + (x.to ? '<strong style="color:var(--gold-light);">' + esc(name(x.to)) + '</strong>' : '<span class="muted">棄権（時間切れ）</span>') + '</div>').join("") +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="panel" style="text-align:center;">' +
      (p && p.ready
        ? '<p class="muted" style="margin:0 0 6px;">ほかの人を待っています</p>'
        : '<button type="button" class="btn primary block" onclick="ready()">' + (v.round < v.maxRounds ? '第' + (v.round + 1) + '回戦へ進む' : '最終結果を見る') + '</button>') +
      '<div style="margin-top:8px;">' + timerHtml(v.deadline, "自動で進むまで") + '</div>' +
    '</div>'
  );
}

function shareText(v) {
  const r = v.ranking || [];
  const max = r.length ? r[0].score : 0;
  const winners = r.filter(x => x.score === max).map(x => x.name).join("・");
  return "【N長1短 online 3回戦の結果】\nポジション：" + (v.position ? v.position.name : "") + "\n優勝：" + winners + "\n" +
    r.map(x => x.name + "：" + x.score + "pt").join(" / ") + "\n#N長1短ゲーム\n" + location.origin + location.pathname;
}

export function viewFinal(v) {
  const r = v.ranking || [];
  const max = r.length ? r[0].score : 0;
  const winners = r.filter(x => x.score === max).map(x => x.name).join("・");
  const host = isHost();
  const text = shareText(v);
  return (
    positionBanner(v.position) +
    '<div class="brass-banner" style="font-size:21px; padding:18px;">👑 総合優勝：' + esc(winners) + ' 👑</div>' +
    '<div class="panel">' +
      '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(135px, 1fr)); gap:9px;">' +
        r.map((x, i) => (
          '<div class="pres-card ' + (x.score === max ? 'winner-glow' : '') + '" style="text-align:center; padding:12px; gap:4px;">' +
            '<div class="muted-dark" style="font-weight:800;">' + (x.score === max ? '👑 ' : '') + (i + 1) + '位</div>' +
            '<div style="font-weight:900; font-size:15px;">' + esc(x.name) + (x.id === v.youId ? '（あなた）' : '') + '</div>' +
            '<div style="font-size:22px; font-weight:900; color:var(--emerald);">' + x.score + 'pt</div>' +
          '</div>'
        )).join("") +
      '</div>' +
    '</div>' +
    '<div class="panel">' +
      '<h3 style="margin:0 0 4px; font-size:17px; color:var(--gold-light);">◆ 余った手札で誕生した謎の人物像</h3>' +
      '<div class="pres-grid" style="margin-bottom:0;">' +
        v.players.map(p => (
          '<div class="pres-card" style="padding:13px;">' +
            '<div style="font-weight:900; margin-bottom:7px;">' + esc(p.name) + ' の余り手札（' + (p.leftover || []).length + '枚）</div>' +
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
          ? (host ? '<button type="button" class="btn navy" onclick="startGame()">もう一度（同じ部屋で）</button>' : '<span class="muted" style="align-self:center;">もう一度遊ぶかはホストが決めます</span>')
          : '<button type="button" class="btn navy" onclick="startMatch()">もう一度ランダムマッチ</button>') +
        '<button type="button" class="btn" onclick="backToTitle()">タイトルに戻る</button>' +
      '</div>' +
    '</div>'
  );
}
