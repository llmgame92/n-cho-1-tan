// N長1短ゲーム（1台で遊ぶ版）: テーマ・回戦のカットインと、N長2短の短所②をめくる演出の中身。
// HTML・文・長さはオンライン版と同じ部品（js/ui/cutin.js・js/ui/parts.js）。出し方は cutin.js。
import { MAX_ROUNDS } from "../state.js";
import { revealItem, roundItem, themeItem } from "../ui/cutin.js";

// テーマのカットイン（対戦の始め・ソロの始め）。solo：ソロは1回きりなので「全3回戦」の代わりに「ソロ・1回きり」
export function themeCutin(pos, { solo = false } = {}) {
  return themeItem(pos, solo ? "ソロ・1回きり" : "全" + MAX_ROUNDS + "回戦");
}

// 回戦のカットイン（対戦の毎回の始め）。two：N長2短（短所②は裏向き）
export function roundCutin(round, pos, flaw, two = false) {
  return roundItem({ round, max: MAX_ROUNDS, flaw, two, pos });
}

// 短所②をめくる演出（裏向きのままドラムロール → めくって表）
export function revealCutin(hidden) {
  return revealItem(hidden, null);
}
