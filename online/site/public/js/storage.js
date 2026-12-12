// N長1短 online の画面: ブラウザ（localStorage）に保存するもの。localStorage を読み書きするのはこのファイルだけ。
// キーは次の3種類だけで、Cookie は使わない。
//   n1on.name              … 自分で入れた名前（文字列）
//   n1on.tok.<部屋コード>   … その部屋に入り直すための合言葉（サーバーが発行した UUID）
//   n1on.banner.closedAt   … 画面下のバナーの × を押した時刻（ミリ秒の数字の文字列）
// 保存できないブラウザ（プライベートモードなど）でも動くよう、失敗は黙って無視する。

const NAME_KEY = "n1on.name";
const TOKEN_KEY = code => "n1on.tok." + code;
const BANNER_KEY = "n1on.banner.closedAt";

export function loadName() {
  try { return localStorage.getItem(NAME_KEY) || ""; } catch (e) { return ""; }
}
export function saveName(name) {
  try { localStorage.setItem(NAME_KEY, name); } catch (e) { /* noop */ }
}
export function getToken(code) {
  try { return localStorage.getItem(TOKEN_KEY(code)) || ""; } catch (e) { return ""; }
}
export function setToken(code, token) {
  try { localStorage.setItem(TOKEN_KEY(code), token); } catch (e) { /* noop */ }
}

// バナーの × を押した時刻（無い・読めないときは 0）
export function loadBannerClosedAt() {
  try { return Number(localStorage.getItem(BANNER_KEY) || 0); } catch (e) { return 0; }
}
export function saveBannerClosedAt(at) {
  try { localStorage.setItem(BANNER_KEY, String(at)); } catch (e) { /* noop */ }
}
