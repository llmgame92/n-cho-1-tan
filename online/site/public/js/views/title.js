// N長1短 online の画面: タイトル・つながらないとき・マッチング待ちの画面。

import { IS_OFFICIAL, OFFICIAL_HOST, OFFICIAL_URL, OFFLINE_URL, SELFHOST_URL, TERMS_URL } from "../config.js";
import { S } from "../state.js";
import { esc } from "../util.js";
import { Servers, serversHtml } from "../servers.js";

function creditLine() {
  return '<p class="hero-sub" style="font-size:12px;opacity:.85;margin-top:6px"><span class="app-version"></span>｜非公式ファンメイド版｜原案：たむらかえさん（<a href="https://www.youtube.com/watch?v=XOJwDgUwL_M" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline">どんじゃす #16</a>）</p>';
}

export function viewTitle() {
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ ONLINE TABLETOP CARD GAME ◆</div>' +
      '<h1 class="hero-title">N長1短 online</h1>' +
      '<p class="hero-sub">それぞれのスマホ・PCから同時に参加。<br>強烈な「短所」を、手札の「長所」で「これなら許せる」に変えた人の勝ち。</p>' +
      creditLine() +
      '<div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">' +
        '<button type="button" class="btn subtle" onclick="openRuleModal()">📖 ルール説明</button>' +
        '<a class="btn subtle" href="' + OFFLINE_URL + '">📱 1台で遊ぶ版はこちら</a>' +
        '<a class="btn subtle" href="' + SELFHOST_URL + '">🛠 自分でホストする</a>' +
      '</div>' +
    '</div>' +
    (IS_OFFICIAL ? '' :
      '<div class="panel community-note">これは有志が立てたサーバーです。運営は公式とは別で、このサーバーの運営者が責任を持ちます。公式サーバーは <a href="' + OFFICIAL_URL + '">' + OFFICIAL_HOST + '</a> です。</div>') +

    '<div class="panel">' +
      '<div class="setting-group">' +
        '<label class="setting-label" for="name-input">あなたの名前（12文字まで・ほかの人に表示されます）</label>' +
        '<input id="name-input" type="text" maxlength="12" autocomplete="nickname" value="' + esc(S.name) + '" oninput="S.name=this.value" placeholder="例：たろう" />' +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-label">🎲 ランダムマッチ</div>' +
      '<p class="muted" style="margin:0 0 10px;">いま待っている人と自動で組みます。20秒で誰も来なければ CPU を入れて始まります。</p>' +
      '<button type="button" class="btn primary block" onclick="startMatch()">ランダムマッチを始める</button>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-label">🏠 部屋を立てて友だちと遊ぶ（2〜4人）</div>' +
      '<p class="muted" style="margin:0 0 10px;">部屋コードか招待 URL を送って入ってもらいます。足りない席は CPU で埋められます。</p>' +
      '<button type="button" class="btn primary block" onclick="createRoom()">部屋を作る</button>' +
      '<div class="join-row">' +
        '<input id="code-input" type="text" maxlength="5" autocomplete="off" autocapitalize="characters" value="' + esc(S.joinCode) + '" oninput="S.joinCode=this.value" placeholder="部屋コード（5文字）" />' +
        '<button type="button" class="btn" onclick="joinRoom()">部屋に入る</button>' +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      '<button type="button" class="srv-toggle" onclick="toggleServers()" aria-expanded="' + Servers.open + '">🌐 みんなのサーバー（有志が立てたサーバー） ' + (Servers.open ? '▲' : '▼') + '</button>' +
      (Servers.open ? '<div style="margin-top:10px;">' + serversHtml() + '</div>' : '') +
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

export function viewDown() {
  const limited = S.down && S.down.limited;
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ ONLINE UNAVAILABLE ◆</div>' +
      '<h2 class="hero-title" style="font-size:24px; line-height:1.35;">オンライン対戦が<br>いま使えません</h2>' +
      (limited
        ? '<p class="hero-sub">今日遊べる回数の上限（無料のサーバー枠）に達しました。<br>上限は毎日 <strong>午前9時（日本時間）</strong>に戻ります（' + resetHint() + '）。</p>'
        : '<p class="hero-sub">サーバーにつながりません。無料のサーバー枠の上限か、一時的な障害の可能性があります。<br>少し時間をおいてお試しください。</p>') +
      '<button type="button" class="btn subtle" onclick="retryOnline()">🔄 もう一度つないでみる</button>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="setting-label">📱 いますぐ遊ぶなら：1台で遊ぶ版</div>' +
      '<p class="muted" style="margin:0 0 10px;">サーバーを使わないので、上限に関係なく遊べます。</p>' +
      '<ul class="down-list">' +
        '<li><strong>ソロモード</strong>：1人でお題に答えて、結果を画像で SNS にシェア</li>' +
        '<li><strong>対戦モード</strong>：1台のスマホを回して 2〜4人で対戦（CPU も入れられます）</li>' +
      '</ul>' +
      '<a class="btn primary block" href="' + OFFLINE_URL + '">1台で遊ぶ版を開く</a>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="setting-label">🛠 オンラインで遊びたいなら：自分でサーバーを立てる</div>' +
      '<p class="muted" style="margin:0 0 10px;">家の PC で立てれば同じ Wi-Fi の人と、自分の Cloudflare（無料）に置けばどこからでも、上限を気にせず遊べます。</p>' +
      '<a class="btn block" href="' + SELFHOST_URL + '">自分でホストする方法を見る</a>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="setting-label">🌐 みんなのサーバー（有志が立てたサーバー）</div>' +
      serversHtml() +
    '</div>' +
    '<div style="text-align:center;"><button type="button" class="btn subtle" onclick="backToTitle()">タイトルへ戻る</button></div>'
  );
}

export function viewQueue() {
  const q = S.queue || { waiting: 1, startAt: Date.now() };
  const sec = Math.max(0, Math.ceil((q.startAt - (Date.now() + S.offset)) / 1000));
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ MATCHING ◆</div>' +
      '<h2 class="hero-title" style="font-size:30px;">対戦相手を探しています</h2>' +
      '<div class="queue-dots"><span></span><span></span><span></span></div>' +
      '<p class="hero-sub">待っている人：<strong>' + q.waiting + '人</strong>（4人そろうとすぐ始まります）<br>' +
        'あと <strong id="queue-countdown">' + sec + '</strong> 秒で始まります（' + (q.waiting >= 2 ? '集まった人数＋CPU' : 'CPU を加えて') + '）</p>' +
      '<button type="button" class="btn" onclick="backToTitle()">やめる</button>' +
    '</div>'
  );
}
