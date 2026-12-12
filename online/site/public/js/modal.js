// N長1短 online の画面: ルール説明の開け閉め。

import { SFX } from "./sfx.js";

export function openRuleModal() { SFX.select(); document.getElementById("rule-modal").classList.add("open"); }
export function closeRuleModal() { SFX.deselect(); document.getElementById("rule-modal").classList.remove("open"); }

export function initModal() {
  const m = document.getElementById("rule-modal");
  // 背景（枠の外）を押したら閉じる
  m.addEventListener("click", ev => { if (ev.target === m) closeRuleModal(); });
}
