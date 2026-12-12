// N長1短ゲーム（1台で遊ぶ版）: 起動（ページの読み込みが終わったら initApp()）。
// ふつうの <script>（ES modules ではない）として index.html から順に読み込む。
// 関数と変数はページ全体で共有される（元は1つの <script> だったものを役割ごとに分けただけ）。

// =========================================================================
// 10. 安全な初期化（DOMContentLoaded / 即時実行 両対応＋try/catch保護）
// =========================================================================
function initApp() {
  try {
    FX.init();
    render();
    loadSharedDeckFromHash();
    window.addEventListener("hashchange", loadSharedDeckFromHash);
  } catch (err) {
    const app = document.getElementById("app");
    if (app) {
      app.innerHTML = '<div class="panel">初期化エラーが発生しました：' + esc(err && err.message ? err.message : String(err)) + '</div>';
    }
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}
