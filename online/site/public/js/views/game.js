// N長1短 online の画面: 対戦中の画面（長所を選ぶ・投票・開票・最終結果）。
// どの画面も { top, main, bar, cue } を返す（render.js が3段に置く）。
//   top  … 上の固定の段（回戦の帯・テーマの札つきの短所）
//   main … 真ん中の段（ここだけスクロールする）
//   bar  … 下の固定の段（その画面で押すボタン。提出した後は「✅ 提出しました」の表示）
//   cue  … 下に続きがあるときの札の種類（hand：手札はあとN枚 / answers：回答はあとN人）

import { S, isHost, me, winnersOf } from "../state.js";
import { esc } from "../util.js";
import { loadHintSeen, saveHintSeen } from "../storage.js";
import { barStatus, busyAttr, byTag, chipHtml, coachHtml, flawsHtml, roundStrip, scoreStrip, screenH1, timerHtml } from "./parts.js";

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
  return rest > 0 ? "あと" + rest + "回戦あるので、今回は" + capOf(v) + "枚まで" : "最終回戦なので、今回は" + capOf(v) + "枚まで（手札すべて）";
}

export function viewSelect(v) {
  const p = me();
  const flag = q => q.submitted ? '<span class="ok-mark">✓</span>' : '<span class="muted">考え中</span>';
  const top = roundStrip(v, "長所を選ぶ", timerHtml(v.deadline)) + flawsHtml(v, true);
  const h1 = screenH1("第" + Number(v.round) + "回戦：長所を選ぶ");
  if (p && p.submitted) {
    return {
      top,
      main: h1 + scoreStrip(v, flag) +
        '<div class="panel center">' +
          ((p.selected || []).length
            ? '<div class="setting-label">出したカード（' + (p.selected || []).length + '枚）</div>' +
              '<div class="chip-list center">' + (p.selected || []).map(chipHtml).join("") + '</div>'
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
  const coach = hintOn("select", v)
    ? coachHtml("select", '<strong>やること：</strong>「' + esc(themeName(v)) + '」として許せる長所をタップ →「決定」。<strong>少ない枚数ほど強い</strong>（10枚を3回戦で使う）。')
    : "";
  return {
    top,
    cue: "hand",
    main: h1 + coach + scoreStrip(v, flag) +
      '<div class="hand-head"><strong>あなたの手札</strong> <span class="cap-note">' + esc(capText(v)) + '</span></div>' +
      (usable === 0 ? '<p class="pass-note">この回は出せるカードがありません（すべて短所と矛盾）。下の「パス」で進んでください。</p>' : '') +
      '<div class="hand-grid">' +
        v.you.hand.map((c, i) => {
          const order = S.sel.indexOf(i);
          const sel = order >= 0;
          const capped = !sel && !c.contra && full;   // 上限に達したので、選んでいないカードは押せない見た目にする（押すと理由を出す）
          return (
            // 矛盾NG のカードは aria-disabled（押すと選べない理由を出すため、disabled にはしない）
            '<button type="button" class="card-btn ' + (c.j ? 'joker ' : '') + (sel ? 'selected ' : '') + (c.contra ? 'blocked' : '') + (capped ? 'capped' : '') + '"' +
              (c.contra || capped ? ' aria-disabled="true"' : ' aria-pressed="' + sel + '"') + ' data-action="toggle-card" data-index="' + i + '">' +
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
      ) : ''),
    bar: usable === 0
      ? '<button type="button" class="btn primary bar-main" data-action="submit-selection"' + (S.pending.select ? ' aria-disabled="true" aria-busy="true"' : '') + '>パス（出せるカードなし）</button>'
      : '<span class="pill sel-pill">選択中：' + S.sel.length + ' / 最大' + cap + '枚<small>少ないほど強い</small></span>' +
        '<button type="button" class="btn primary bar-main" data-action="submit-selection"' + (S.pending.select ? ' aria-disabled="true" aria-busy="true"' : '') + '>この' + S.sel.length + '枚で決定する</button>'
  };
}

export function viewVote(v) {
  const p = me();
  const voted = p && p.voted;
  const flag = q => q.voted ? '<span class="ok-mark">投票済</span>' : '<span class="muted">投票中</span>';
  const top = roundStrip(v, "投票", timerHtml(v.deadline)) + flawsHtml(v, true);
  const pick = !voted && v.players.some(q => q.id === S.votePick && !q.passed) ? S.votePick : null;
  const coach = !voted && hintOn("vote", v)
    ? coachHtml("vote", '<strong>やること：</strong>一番「許せる」と思った人に1票。<strong>自分にも入れられます。</strong>同票なら枚数が少ない人の勝ち。')
    : "";
  // 回答のカード（mockup.html の vote-pick）。投票する前はボタンで、タップで選ぶ（sel）。JOKER は投票の段の始めだけきらきらさせる
  const glow = Date.now() < S.jokerUntil;
  const chips = q => (q.selected || []).length
    ? (q.selected || []).map(c => '<span class="chipg' + (c.j ? ' joker' + (glow ? ' joker-reveal' : '') : '') + '">' + (c.j ? '👑 ' : '') + esc(c.t) + (c.by ? ' <small class="by-inline">✍️' + esc(c.by) + '</small>' : '') + '</span>').join("")
    : '<span class="muted-dark">' + (q.passed ? 'パス（出せるカードなし）' : 'カードなし') + '</span>';
  const body = (q, side) => (
    '<span class="vp-head"><span>' + (voted || q.passed ? '' : '<span class="radio" aria-hidden="true"></span>') + esc(q.name) + (q.id === v.youId ? ' <span class="muted-dark">（自分）</span>' : '') + '</span>' +
      '<span class="pill">' + (q.passed ? 'パス' : (q.selected || []).length + '枚') + '</span></span>' +
    '<span class="vp-chips">' + chips(q) + '</span>' +
    (q.timedOut ? '<span class="muted-dark timeout-note">⏱ 時間切れ（' + (q.usedDraft ? '選びかけの下書きを出しました' : 'CPU が代わりに選びました') + '）</span>' : '') +
    ((q.selected || []).some(c => c.contra) ? '<span class="contra-stamp">⚠️ 矛盾発生！</span>' : '') +
    (side || '')
  );
  // パスした人（出せるカードなし）は投票の候補から外す：押せない札で「パス」と出す
  const cards = v.players.map(q => {
    if (q.passed) return '<div class="vote-pick passed">' + body(q, '<span class="muted-dark pass-out">投票の候補から外れます</span>') + '</div>';
    if (voted) {
      const mine = v.you.vote === q.id;
      return '<div class="vote-pick' + (mine ? ' sel' : '') + '">' + body(q, mine ? '<span class="pill gold-mini my-vote-pill">あなたの1票</span>' : '') + '</div>';
    }
    const on = pick === q.id;
    return '<button type="button" class="vote-pick' + (on ? ' sel' : '') + '" aria-pressed="' + on + '" data-action="pick-vote" data-pid="' + esc(q.id) + '">' + body(q) + '</button>';
  }).join("");
  const target = pick ? v.players.find(q => q.id === pick) : null;
  return {
    top,
    cue: "answers",
    main: screenH1("第" + Number(v.round) + "回戦：投票") +
      '<p class="vote-question">どれが一番「' + esc(themeName(v)) + 'として」許せる？</p>' +
      coach +
      '<div class="vote-list-picks" role="group" aria-label="回答">' + cards + '</div>' +
      scoreStrip(v, flag),
    bar: voted
      ? barStatus("✅ 投票しました（ほかの人を待っています）")
      : target
        ? '<button type="button" class="btn primary bar-main" data-action="vote" data-pid="' + esc(target.id) + '"' + busyAttr("vote") + '>' + esc(target.name) + ' に投票する</button>'
        : '<button type="button" class="btn primary bar-main" disabled>回答をタップして選んでください</button>'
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
    top: roundStrip(v, "開票", timerHtml(v.deadline, "自動で次へ")) + flawsHtml(v, true),
    main: screenH1("第" + Number(v.round) + "回戦：開票結果") +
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
      '</div>',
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
  const winners = tops.map(x => x.name).join("・");
  const host = isHost();
  const text = shareText(v);
  const share = '<a class="btn bar-share" target="_blank" rel="noopener noreferrer" href="https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '">𝕏 で結果を共有</a>';
  const again = v.mode === "room"
    ? (host
      ? '<button type="button" class="btn primary bar-main" data-action="start-game"' + busyAttr("start") + '>もう一度（同じ部屋で）</button>'
      : '<p class="bar-status bar-status--sub">もう一度遊ぶかはホストが決めます</p>')
    : '<button type="button" class="btn primary bar-main" data-action="start-match">もう一度ランダムマッチ</button>';
  return {
    top: roundStrip(v, v.position ? "テーマ：" + v.position.name : "", ""),
    main: screenH1("最終結果") +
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
      '<div class="center final-back"><button type="button" class="btn" data-action="back-to-title">タイトルに戻る</button></div>',
    bar: share + again
  };
}
