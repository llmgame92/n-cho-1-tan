// N長1短 online の画面: テーマ・回戦のカットイン（長所を選ぶ段の始め）と、N長2短の短所②をめくる演出（投票の段の始め）。
// 出し方（順番・時間・タップで次へ・Esc で閉じる・動きを減らす設定）は1台版と同じ js/ui/cutin.js（正本は shared/ui/cutin.js）。
//   ・長さはサーバーの state の cutinMs（core/src/limits.js の THEME_CUTIN_SEC・ROUND_CUTIN_SEC・REVEAL_SEC）。
//     サーバーはこの長さを締め切りに足しているので、演出のあいだ画面の時計は止まっている（render.js の tickTimers・state の introUntil）
//   ・第1回戦はテーマの直後に回戦を続けて出す
// 出すかどうか（途中から入り直した人・開き直した人には出さない）は session.js が決める。

import { SFX } from "./sfx.js";
import { reducedMotion } from "./fx.js";
import { announce } from "./util.js";
import { createCutin, revealItem, roundItem, themeItem } from "./ui/cutin.js";

const ctl = createCutin({
  box: () => document.getElementById("cutin"),
  sfx: SFX,
  announce,
  reduced: reducedMotion
});

const ms = (v, k) => Number(v.cutinMs && v.cutinMs[k]) || 0;

export function cutinOpen() { return ctl.active(); }

// withTheme：テーマのカットインを先に出す（対戦の始め＝第1回戦）。left：演出の残り（ミリ秒。途中から見た人は短くなる）
export function playRoundCutins(v, withTheme, left) {
  const pos = v.position || { icon: "", name: "", desc: "" };
  const items = [];
  let rest = Number(left) || 0;
  const take = full => { const t = Math.min(full, rest); rest -= t; return t; };
  if (withTheme) items.push(themeItem(pos, "全" + Number(v.maxRounds) + "回戦", take(ms(v, "theme"))));
  items.push(roundItem({ round: Number(v.round) || 1, max: Number(v.maxRounds) || 3, flaw: v.flaws ? v.flaws.visible : "", two: !!(v.flaws && v.flaws.hasHidden), pos }, take(ms(v, "round"))));
  ctl.play(items.filter(x => x.ms > 0));
}

// N長2短：伏せた短所②をめくる演出。done：閉じた後（表にした短所②を上の段に出す）
export function playReveal(v, left, done) {
  ctl.play([revealItem(v.flaws.hidden, v.flaws.hiddenBy, Math.min(ms(v, "reveal"), left))], done);
}

export function skipCutin() { ctl.next(); }
export function closeCutins() { ctl.close(); }

export function initCutin() {
  const el = document.getElementById("cutin");
  if (!el) return;
  el.addEventListener("click", ev => { ev.preventDefault(); skipCutin(); });
  // 出ているあいだのキー：後ろの画面のボタンに届かないよう、先に受け取る
  document.addEventListener("keydown", ev => {
    if (!cutinOpen()) return;
    if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closeCutins(); }
    else if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ev.stopPropagation(); skipCutin(); }
  }, true);
}
