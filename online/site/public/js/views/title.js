// N長1短 online の画面: タイトル・つながらないとき・マッチング待ちの画面。

import { CREDIT_URL, IS_OFFICIAL, OFFICIAL_HOST, OFFICIAL_URL, OFFLINE_URL, SELFHOST_URL, TERMS_URL } from "../config.js";
import { S } from "../state.js";
import { esc } from "../util.js";

function creditLine() {
  return '<p class="hero-sub credit-line"><span class="app-version"></span>｜非公式ファンメイド版｜原案：たむらかえさん（<a class="link-inherit" href="' + CREDIT_URL + '" target="_blank" rel="noopener noreferrer">どんじゃす #16</a>）</p>';
}

export function viewTitle() {
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ ONLINE TABLETOP CARD GAME ◆</div>' +
      '<h1 class="hero-title" tabindex="-1">N長1短 online</h1>' +
      '<p class="hero-sub">それぞれのスマホ・PCから同時に参加。<br>強烈な「短所」を、手札の「長所」で「これなら許せる」に変えた人の勝ち。</p>' +
      creditLine() +
      '<div class="btn-row">' +
        '<button type="button" class="btn subtle" data-action="open-rules" data-key="rules-title">📖 ルール説明</button>' +
        '<a class="btn subtle" href="' + OFFLINE_URL + '">📱 1台で遊ぶ版はこちら</a>' +
        '<a class="btn subtle" href="' + SELFHOST_URL + '">🛠 自分でホストする</a>' +
      '</div>' +
    '</div>' +
    (IS_OFFICIAL ? '' :
      '<div class="panel community-note">これは有志が立てたサーバーです。運営は公式とは別で、このサーバーの運営者が責任を持ちます。公式サーバーは <a href="' + OFFICIAL_URL + '">' + OFFICIAL_HOST + '</a> です。</div>') +

    // はじめての人の入口（遊び方ガイドを開く）と3つの流れの要約
    '<div class="guide-entry-wrap">' +
      '<button type="button" class="guide-entry" data-action="open-guide" data-key="guide-title">' +
        '<span class="ge-icon" aria-hidden="true">🔰</span>' +
        '<span>はじめての人へ　30秒で分かる遊び方<span class="ge-sub">お題 → 長所を選ぶ → みんなで投票、の3ステップ</span></span>' +
      '</button>' +
      '<div class="steps-mini" role="list" aria-label="遊び方の流れ">' +
        '<div role="listitem"><strong>1</strong>テーマと短所が出る</div>' +
        '<div role="listitem"><strong>2</strong>許せる長所を選ぶ<br>（少ないほど強い）</div>' +
        '<div role="listitem"><strong>3</strong>一番許せる人に投票</div>' +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-group">' +
        '<label class="setting-label" for="name-input">あなたの名前（12文字まで・ほかの人に表示されます）</label>' +
        '<input id="name-input" type="text" maxlength="12" autocomplete="nickname" value="' + esc(S.name) + '" data-bind="name" placeholder="例：たろう" />' +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-label">🎲 ランダムマッチ</div>' +
      '<p class="muted mb-10">いま待っている人と自動で組みます。20秒で誰も来なければ CPU を入れて始まります。</p>' +
      '<button type="button" class="btn primary block" data-action="start-match">ランダムマッチを始める</button>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-label">🏠 部屋を立てて友だちと遊ぶ（2〜4人）</div>' +
      '<p class="muted mb-10">部屋コードか招待 URL を送って入ってもらいます。足りない席は CPU で埋められます。</p>' +
      '<button type="button" class="btn primary block" data-action="create-room"' + (S.busy.create ? ' aria-disabled="true" aria-busy="true"' : '') + '>' + (S.busy.create ? '部屋を作っています…' : '部屋を作る') + '</button>' +
      '<div class="join-row">' +
        '<input id="code-input" type="text" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="部屋コード（5文字）"' +
          ' aria-describedby="' + (S.codeError ? 'code-error ' : '') + 'code-hint"' + (S.codeError ? ' aria-invalid="true"' : '') +
          ' value="' + esc(S.joinCode) + '" data-bind="joinCode" data-enter="join-room" placeholder="部屋コード（5文字）" />' +
        '<button type="button" class="btn" data-action="join-room">部屋に入る</button>' +
      '</div>' +
      (S.codeError ? '<p id="code-error" class="field-error">' + esc(S.codeError) + '</p>' : '') +
      '<p id="code-hint" class="muted mt-6">コードは英大文字と数字の5文字です。読み間違えやすい 0（ゼロ）・O・1（イチ）・I・L は使いません。</p>' +
    '</div>' +
    footerHtml()
  );
}

function footerHtml() {
  return (
    '<footer class="site-footer">' +
      '<a href="' + TERMS_URL + '">免責事項・データの扱い</a>｜<a href="' + TERMS_URL + '#contact">お問い合わせ</a>｜<a href="' + SELFHOST_URL + '">自分でホストする</a>' +
      '<div>非公式ファンメイド版｜原案：たむらかえさん（どんじゃす #16）｜<span class="app-version"></span></div>' +
    '</footer>'
  );
}

// 無料枠は毎日 UTC 0時（日本時間 午前9時）に戻る
function resetHint() {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const min = Math.max(1, Math.round((next - now.getTime()) / 60000));
  return "あと約" + (min >= 60 ? Math.floor(min / 60) + "時間" : "") + (min % 60) + "分";
}

// 停止モード（運営者がオンライン版を止めている）。混雑・上限とは別の文面。自動ではつなぎ直さない
function viewPaused() {
  const code = S.down && S.down.code;
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ PAUSED ◆</div>' +
      '<h1 class="hero-title hero-title--xs" tabindex="-1">オンライン版を<br>いま一時停止しています</h1>' +
      '<p class="hero-sub">運営者がオンライン版を一時的に止めています。<br>しばらくしてから「もう一度確かめる」を押してください。</p>' +
      (code ? '<p class="hero-sub">再開していれば、部屋 <strong>' + esc(code) + '</strong> に戻ります（部屋が残っていれば）。</p>' : '') +
      '<button type="button" class="btn subtle" data-action="retry-online">🔄 もう一度確かめる</button>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="setting-label">📱 いますぐ遊ぶなら：1台で遊ぶ版</div>' +
      '<p class="muted mb-10">サーバーを使わないので、オンライン版を止めているあいだも遊べます。</p>' +
      '<ul class="down-list">' +
        '<li><strong>ソロモード</strong>：1人でお題に答えて、結果を画像で SNS にシェア</li>' +
        '<li><strong>対戦モード</strong>：1台のスマホを回して 2〜4人で対戦（CPU も入れられます）</li>' +
      '</ul>' +
      '<a class="btn primary block" href="' + OFFLINE_URL + '">1台で遊ぶ版を開く</a>' +
    '</div>' +
    '<div class="center"><button type="button" class="btn subtle" data-action="back-to-title">タイトルへ戻る</button></div>'
  );
}

export function viewDown() {
  if (S.down && S.down.maintenance) return viewPaused();
  const limited = S.down && S.down.limited;
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ ONLINE UNAVAILABLE ◆</div>' +
      '<h1 class="hero-title hero-title--xs" tabindex="-1">オンライン対戦が<br>いま使えません</h1>' +
      (limited
        ? '<p class="hero-sub">今日遊べる回数の上限（無料のサーバー枠）に達しました。<br>上限は毎日 <strong>午前9時（日本時間）</strong>に戻ります（' + resetHint() + '）。</p>'
        : S.down && S.down.internal
          ? '<p class="hero-sub">サーバーで問題が起きています（不具合の可能性があります）。<br>少し時間をおいてお試しください。続くときは<a href="' + TERMS_URL + '#contact">お問い合わせ</a>ください。</p>'
          : '<p class="hero-sub">サーバーにつながりません。一時的な障害か、無料のサーバー枠の上限の可能性があります。<br>少し時間をおいてお試しください。</p>') +
      '<button type="button" class="btn subtle" data-action="retry-online">🔄 もう一度つないでみる</button>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="setting-label">📱 いますぐ遊ぶなら：1台で遊ぶ版</div>' +
      '<p class="muted mb-10">サーバーを使わないので、上限に関係なく遊べます。</p>' +
      '<ul class="down-list">' +
        '<li><strong>ソロモード</strong>：1人でお題に答えて、結果を画像で SNS にシェア</li>' +
        '<li><strong>対戦モード</strong>：1台のスマホを回して 2〜4人で対戦（CPU も入れられます）</li>' +
      '</ul>' +
      '<a class="btn primary block" href="' + OFFLINE_URL + '">1台で遊ぶ版を開く</a>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="setting-label">🛠 オンラインで遊びたいなら：自分でサーバーを立てる</div>' +
      '<p class="muted mb-10">家の PC で立てれば同じ Wi-Fi の人と、自分の Cloudflare（無料）に置けばどこからでも、上限を気にせず遊べます。</p>' +
      '<a class="btn block" href="' + SELFHOST_URL + '">自分でホストする方法を見る</a>' +
    '</div>' +
    '<div class="center"><button type="button" class="btn subtle" data-action="back-to-title">タイトルへ戻る</button></div>'
  );
}

export function viewQueue() {
  const q = S.queue || { waiting: 1, startAt: Date.now() };
  const sec = Math.max(0, Math.ceil((q.startAt - (Date.now() + S.offset)) / 1000));
  const waiting = Number(q.waiting) || 1;
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ MATCHING ◆</div>' +
      '<h1 class="hero-title hero-title--l" tabindex="-1">対戦相手を探しています</h1>' +
      '<div class="queue-dots" aria-hidden="true"><span></span><span></span><span></span></div>' +
      '<p class="hero-sub">待っている人：<strong>' + waiting + '人</strong>（4人そろうとすぐ始まります）<br>' +
        'あと <strong id="queue-countdown">' + sec + '</strong> 秒で始まります（' + (waiting >= 2 ? '集まった人数＋CPU' : 'CPU を加えて') + '）</p>' +
      '<button type="button" class="btn" data-action="back-to-title">やめる</button>' +
    '</div>'
  );
}
