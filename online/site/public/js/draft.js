// N長1短 online の画面: 書きかけ（自作カードの入力・選んでいる手札・JOKER の文）を sessionStorage に残し、
// 読み込み直したときに戻す。戻すのは部屋コード・段階（状態と回）・締め切りが同じときだけ。

import { S, blankCustom } from "./state.js";
import { clearDraft, loadDraft, saveDraft } from "./storage.js";

const CARD_MAX = 30;
const phaseOf = v => String(v.status) + ":" + Number(v.round);

export function keepDraft() {
  const v = S.view;
  if (!v || !S.code || (v.status !== "custom" && v.status !== "select")) return;
  saveDraft({ code: S.code, phase: phaseOf(v), deadline: Number(v.deadline) || 0, custom: S.custom, sel: S.sel, joker: S.jokerText });
}

export function dropDraft() { clearDraft(); }

// 段階が変わった直後（読み込み直した直後を含む）に呼ぶ。戻したら true
export function restoreDraft(v) {
  const d = loadDraft();
  if (!d || d.code !== S.code || d.phase !== phaseOf(v) || d.deadline !== (Number(v.deadline) || 0)) return false;
  if (v.status === "custom" && Array.isArray(d.custom)) {
    S.custom = blankCustom().map((c, i) => {
      const x = d.custom[i];
      return x && typeof x === "object" ? { kind: x.kind === "flaw" ? "flaw" : "strength", text: Array.from(String(x.text || "")).slice(0, CARD_MAX).join("") } : c;
    });
  }
  if (v.status === "select" && v.you) {
    const hand = v.you.hand;
    const sel = Array.isArray(d.sel) ? d.sel : [];
    S.sel = sel.filter((i, k) => Number.isInteger(i) && i >= 0 && i < hand.length && !hand[i].contra && sel.indexOf(i) === k);
    S.jokerText = Array.from(String(d.joker || "")).slice(0, CARD_MAX).join("");
  }
  return true;
}
