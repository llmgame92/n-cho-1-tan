// N長1短 online の画面: 描き直しをまたいでフォーカスを保つための「要素の名前」。
// 画面は innerHTML で描き直すので、同じボタン・入力欄でも要素は作り直される。そこで要素に名前（key）を付けて、
// 描き直す前にフォーカスしていた要素と同じ名前の要素へ、描き直した後にフォーカスを戻す。
//   名前の決め方：data-key があればそれ → 無ければ id → 無ければ data-action と値（data-index など）
// 同じ画面に同じ data-action が2つある所（例：上のバーとタイトルの「ルール」）には data-key を付けて分ける。

const FOCUSABLE = "button, input, textarea, select, a[href], [tabindex]";

export function keyOf(el) {
  if (!el || el === document.body || !el.dataset) return null;
  if (el.dataset.key) return "k:" + el.dataset.key;
  if (el.id) return "#" + el.id;
  const a = el.dataset.action;
  if (!a) return null;
  const d = el.dataset;
  return "a:" + a + "|" + (d.index || "") + "|" + (d.pid || "") + "|" + (d.setting || "") + "|" + (d.value || "") + "|" + (d.kind || "");
}

export function findByKey(key, root) {
  if (!key) return null;
  const list = (root || document).querySelectorAll(FOCUSABLE);
  for (const el of list) if (keyOf(el) === key) return el;
  return null;
}

// el にフォーカスを移す（画面は動かさない）
export function focusQuietly(el) {
  if (!el) return false;
  try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
  return document.activeElement === el;
}
