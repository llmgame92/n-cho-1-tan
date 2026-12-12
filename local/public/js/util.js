// N長1短ゲーム（1台で遊ぶ版）: 小道具（シャッフル・HTML エスケープ esc()・矛盾の判定・トースト・コピー・ルール説明の開閉）。
// ふつうの <script>（ES modules ではない）として index.html から順に読み込む。
// 関数と変数はページ全体で共有される（元は1つの <script> だったものを役割ごとに分けただけ）。

// =========================================================================
// 4. ユーティリティ
// =========================================================================
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHashtagPart(str) {
  return String(str)
    .replace(/[（）()「」『』・＆&!！?？\s　]/g, "")
    .slice(0, 18);
}

function isContradicting(cardText, flawList) {
  if (cardText === JOKER_ID) return false;
  return flawList.some(f => (CONTRADICTIONS[f] || []).includes(cardText));
}

// デッキ（短所・長所）の編集。初期カードは「外す／戻す」、追加カードは「追加／削除」。
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
}

function copyText(text, msg) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    SFX.select();
    showToast(msg || "コピーしました");
  } catch (e) {
    showToast("コピーに失敗しました");
  }
}

function openRuleModal() {
  SFX.select();
  const el = document.getElementById("rule-modal");
  if (el) el.classList.add("open");
}

function closeRuleModal() {
  SFX.deselect();
  const el = document.getElementById("rule-modal");
  if (el) el.classList.remove("open");
}
