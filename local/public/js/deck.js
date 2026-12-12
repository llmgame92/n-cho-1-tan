// N長1短ゲーム（1台で遊ぶ版）: デッキ編集と共有。編集内容は localStorage（n1tan.deck.v1）に保存し、共有は URL の #deck= に入れる（サーバーへは送らない）。
// ふつうの <script>（ES modules ではない）として index.html から順に読み込む。
// 関数と変数はページ全体で共有される（元は1つの <script> だったものを役割ごとに分けただけ）。

const DECK_STORAGE_KEY = "n1tan.deck.v1";
const DECK_MAX_LEN = 40;
const deckState = { tab: "flaws", saveFailed: false };
let deckEdit = loadDeckEdit();

function emptyDeckEdit() {
  return { flaws: { added: [], removed: [] }, strengths: { added: [], removed: [] } };
}
function loadDeckEdit() {
  const base = emptyDeckEdit();
  try {
    const raw = window.localStorage.getItem(DECK_STORAGE_KEY);
    if (!raw) return base;
    const d = JSON.parse(raw);
    ["flaws", "strengths"].forEach(k => {
      ["added", "removed"].forEach(f => {
        const v = d && d[k] && d[k][f];
        if (Array.isArray(v)) base[k][f] = v.filter(x => typeof x === "string" && x.trim()).map(x => x.trim().slice(0, DECK_MAX_LEN));
      });
    });
  } catch (e) {
    deckState.saveFailed = true;
  }
  return base;
}
function saveDeckEdit() {
  try {
    window.localStorage.setItem(DECK_STORAGE_KEY, JSON.stringify(deckEdit));
    deckState.saveFailed = false;
  } catch (e) {
    deckState.saveFailed = true;
  }
}
function deckDefaults(kind) { return kind === "flaws" ? FLAWS : STRENGTHS; }
function activeDeck(kind) {
  const e = deckEdit[kind];
  const removed = new Set(e.removed);
  return deckDefaults(kind).filter(c => !removed.has(c)).concat(e.added);
}
function activeFlaws() { return activeDeck("flaws"); }
function activeStrengths() { return activeDeck("strengths"); }

// ゲーム開始に必要な枚数（1人10枚・短所は1回戦に1枚、N長2短は2枚）
function deckRequirement(mode) {
  const s = state.setup;
  const flawPerRound = s.rule === "blackjack" ? 2 : 1;
  if (mode === "solo") {
    return { flaws: flawPerRound, strengths: s.soloJoker ? 9 : 10 };
  }
  return { flaws: flawPerRound * state.maxRounds, strengths: (s.multiJoker ? 9 : 10) * s.playerCount };
}
function deckShortage(mode) {
  const need = deckRequirement(mode);
  const f = activeFlaws().length, st = activeStrengths().length;
  const msgs = [];
  if (f < need.flaws) msgs.push("短所があと" + (need.flaws - f) + "枚");
  if (st < need.strengths) msgs.push("長所があと" + (need.strengths - st) + "枚");
  return msgs.length ? ("デッキが足りません（" + msgs.join("・") + "必要です）") : "";
}

// ---- デッキの共有（URL の #deck= に、追加カードと外した初期カードの番号を圧縮して入れる） ----
const DECK_SHARE_BASE = "https://n-cho-1-tan.pages.dev/";
function bytesToB64url(bytes) {
  let bin = "";
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}
async function streamBytes(stream, cap) {
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    total += r.value.length;
    if (cap && total > cap) { try { await reader.cancel(); } catch (e) {} throw new Error("too large"); }
    chunks.push(r.value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  chunks.forEach(c => { out.set(c, o); o += c.length; });
  return out;
}
async function encodeDeckCode() {
  const idx = kind => deckEdit[kind].removed.map(t => deckDefaults(kind).indexOf(t)).filter(i => i >= 0);
  const obj = { v: 1, f: { a: deckEdit.flaws.added, r: idx("flaws") }, s: { a: deckEdit.strengths.added, r: idx("strengths") } };
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (window.CompressionStream) {
    try {
      const z = await streamBytes(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw")));
      return "z" + bytesToB64url(z);
    } catch (e) { /* 圧縮できない環境はそのまま */ }
  }
  return "j" + bytesToB64url(bytes);
}
async function decodeDeckCode(code) {
  if (!/^[zj][A-Za-z0-9_-]+$/.test(code) || code.length > 16000) return null;
  try {
    let bytes = b64urlToBytes(code.slice(1));
    if (code[0] === "z") {
      if (!window.DecompressionStream) return null;
      bytes = await streamBytes(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")), 65536);
    }
    const d = JSON.parse(new TextDecoder().decode(bytes));
    if (!d || d.v !== 1) return null;
    const edit = emptyDeckEdit();
    [["flaws", "f"], ["strengths", "s"]].forEach(([kind, key]) => {
      const part = d[key] || {};
      const defs = deckDefaults(kind);
      edit[kind].removed = (Array.isArray(part.r) ? part.r : []).filter(i => Number.isInteger(i) && i >= 0 && i < defs.length).map(i => defs[i]);
      const seen = new Set(defs);
      edit[kind].added = (Array.isArray(part.a) ? part.a : []).slice(0, 200)
        .filter(x => typeof x === "string").map(x => x.replace(/\s+/g, " ").trim().slice(0, DECK_MAX_LEN))
        .filter(x => x && !seen.has(x) && (seen.add(x), true));
    });
    return edit;
  } catch (e) {
    return null;
  }
}
async function shareDeck() {
  SFX.select();
  const url = DECK_SHARE_BASE + "#deck=" + await encodeDeckCode();
  const text = "N長1短ゲームのデッキを共有します（短所" + activeFlaws().length + "・長所" + activeStrengths().length + "）";
  if (navigator.share) {
    navigator.share({ title: "N長1短ゲームのデッキ", text, url }).catch(() => {});
    return;
  }
  copyText(url, "デッキの共有 URL をコピーしました（オンライン版の部屋でも読み込めます）");
}
async function loadSharedDeckFromHash() {
  const m = location.hash.match(/deck=([A-Za-z0-9_-]+)/);
  if (!m) return;
  const clearHash = () => { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} };
  const edit = await decodeDeckCode(m[1]);
  if (!edit) { clearHash(); showToast("共有されたデッキを読み込めませんでした"); return; }
  const count = kind => deckDefaults(kind).length - edit[kind].removed.length + edit[kind].added.length;
  const ok = window.confirm("共有されたデッキを読み込みますか？\n短所" + count("flaws") + "枚・長所" + count("strengths") + "枚（追加カード" + (edit.flaws.added.length + edit.strengths.added.length) + "枚）\n\n今このブラウザに保存しているデッキは置き換わります。");
  clearHash();
  if (!ok) return;
  deckEdit = edit;
  saveDeckEdit();
  SFX.submit();
  render();
  showToast("共有されたデッキを読み込みました");
}

function openDeckModal() {
  SFX.select();
  renderDeckModal();
  const el = document.getElementById("deck-modal");
  if (el) el.classList.add("open");
}
function closeDeckModal() {
  SFX.deselect();
  const el = document.getElementById("deck-modal");
  if (el) el.classList.remove("open");
  render();
}
function deckSetTab(tab) {
  SFX.select();
  deckState.tab = tab;
  renderDeckModal();
}
function deckAdd() {
  const input = document.getElementById("deck-add-input");
  if (!input) return;
  const text = input.value.replace(/\s+/g, " ").trim().slice(0, DECK_MAX_LEN);
  const kind = deckState.tab;
  if (!text) { showToast("カードの内容を入力してください"); return; }
  if (activeDeck(kind).includes(text)) { showToast("同じカードがすでにあります"); return; }
  const e = deckEdit[kind];
  if (deckDefaults(kind).includes(text)) {
    e.removed = e.removed.filter(x => x !== text);   // 外していた初期カードを戻す
  } else {
    e.added.push(text);
  }
  saveDeckEdit();
  SFX.submit();
  showToast("「" + text + "」を追加しました");
  renderDeckModal(true);
}
function deckToggleDefault(kind, idx) {
  const card = deckDefaults(kind)[idx];
  if (card === undefined) return;
  const e = deckEdit[kind];
  if (e.removed.includes(card)) {
    e.removed = e.removed.filter(x => x !== card);
    SFX.select();
  } else {
    e.removed.push(card);
    SFX.deselect();
  }
  saveDeckEdit();
  renderDeckModal();
}
function deckDeleteAdded(kind, idx) {
  const e = deckEdit[kind];
  if (idx < 0 || idx >= e.added.length) return;
  e.added.splice(idx, 1);
  SFX.deselect();
  saveDeckEdit();
  renderDeckModal();
}
function deckReset() {
  const label = deckState.tab === "flaws" ? "短所" : "長所";
  if (!window.confirm(label + "のデッキを初期状態に戻します。追加したカードは消えます。よろしいですか？")) return;
  deckEdit[deckState.tab] = { added: [], removed: [] };
  saveDeckEdit();
  SFX.deselect();
  showToast(label + "のデッキを初期状態に戻しました");
  renderDeckModal();
}
function renderDeckModal(focusInput) {
  const body = document.getElementById("deck-modal-body");
  if (!body) return;
  const kind = deckState.tab;
  const e = deckEdit[kind];
  const removed = new Set(e.removed);
  const label = kind === "flaws" ? "短所" : "長所";
  const nF = activeFlaws().length, nS = activeStrengths().length;
  const warnSolo = deckShortage("solo"), warnMulti = deckShortage("multi");
  const warn = state.setup.mode === "solo" ? warnSolo : warnMulti;
  const placeholder = kind === "flaws" ? "例：LINEの返信が3日後" : "例：誕生日を絶対に忘れない";

  let html =
    '<div class="deck-tabs">' +
      '<button type="button" class="deck-tab ' + (kind === "flaws" ? "active" : "") + '" onclick="deckSetTab(\'flaws\')">短所（' + nF + '枚）</button>' +
      '<button type="button" class="deck-tab ' + (kind === "strengths" ? "active" : "") + '" onclick="deckSetTab(\'strengths\')">長所（' + nS + '枚）</button>' +
    '</div>' +
    '<form class="deck-add" onsubmit="event.preventDefault(); deckAdd();">' +
      '<input id="deck-add-input" type="text" maxlength="' + DECK_MAX_LEN + '" placeholder="' + placeholder + '" enterkeyhint="done" />' +
      '<button type="submit">追加</button>' +
    '</form>' +
    '<button type="button" class="btn block deck-share-btn" onclick="shareDeck()">🔗 このデッキを共有（URL を作る）</button>' +
    '<p class="deck-note">' + label + 'カードを' + DECK_MAX_LEN + '文字まで追加できます。初期カードは「外す」でデッキから抜き、「戻す」で戻せます。編集はこのブラウザにだけ保存されます。</p>' +
    (deckState.saveFailed ? '<p class="deck-note warn">このブラウザでは保存できないため、ページを閉じると編集が元に戻ります。</p>' : '') +
    (warn ? '<p class="deck-note warn">今の設定では' + warn + '</p>' : '');

  if (e.added.length) {
    html += '<div class="rule-section-title">追加したカード（' + e.added.length + '枚）</div><ul class="deck-list">' +
      e.added.map((c, i) => (
        '<li class="deck-item"><span class="deck-tag">追加</span><span class="deck-text">' + esc(c) + '</span>' +
        '<button type="button" onclick="deckDeleteAdded(\'' + kind + '\',' + i + ')">削除</button></li>'
      )).join("") + '</ul>';
  }
  const defs = deckDefaults(kind);
  html += '<div class="rule-section-title">初期カード（' + (defs.length - defs.filter(c => removed.has(c)).length) + ' / ' + defs.length + '枚）</div><ul class="deck-list">' +
    defs.map((c, i) => {
      const off = removed.has(c);
      return '<li class="deck-item' + (off ? ' removed' : '') + '"><span class="deck-text">' + esc(c) + '</span>' +
        '<button type="button" onclick="deckToggleDefault(\'' + kind + '\',' + i + ')">' + (off ? '戻す' : '外す') + '</button></li>';
    }).join("") + '</ul>' +
    '<div class="deck-actions">' +
      '<button type="button" class="btn" onclick="deckReset()">' + label + 'を初期状態に戻す</button>' +
      '<button type="button" class="btn primary" onclick="closeDeckModal()">閉じる</button>' +
    '</div>';

  body.innerHTML = html;
  if (focusInput) {
    const inp = document.getElementById("deck-add-input");
    if (inp) inp.focus();
  }
}

// プレイヤー名の既定値（人間は「プレイヤーN」、CPU は「CPU A〜C」）
