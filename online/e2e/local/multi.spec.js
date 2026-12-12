// 1台で遊ぶ版：対戦モード（1台を回して4人。人間2人＋CPU 2人・N長2短・JOKER）を最後まで
import { test, expect } from "../support/test.js";
import { LOCAL_URL } from "../support/urls.js";
import { clickUntil, closeCutin, cutin, localTitle, openLocalTitle, playLocalMultiToFinal, roundNow } from "../support/local.js";

test.use({ baseURL: LOCAL_URL });

test("対戦モード：4人（人間2人・CPU 2人）、N長2短・JOKER で3回戦を最後まで遊ぶ", async ({ page }) => {
  await openLocalTitle(page);
  await page.getByRole("button", { name: "対戦モード（2〜4人）" }).click();
  await page.getByRole("button", { name: "N長2短（ブラックジャック）" }).click();
  await page.getByRole("button", { name: "ON", exact: true }).click();
  await page.getByRole("button", { name: "4人", exact: true }).click();

  // プレイヤー設定：P1〜P4 の名前の欄が上から並ぶ。P2 を人間にする（ほかは既定の CPU）
  const names = page.getByRole("textbox");
  await expect(names).toHaveCount(4);
  // 役の切り替えボタンは、見た目は「人間」「CPU」、読み上げでは「P2 はCPU（押すと人間に切り替え）」
  await page.getByRole("button", { name: "P2 はCPU（押すと人間に切り替え）", exact: true }).click();
  await expect(page.getByRole("button", { name: "P2 は人間（押すとCPUに切り替え）", exact: true })).toHaveText("人間");
  await expect(page.getByRole("button", { name: /^P\d は人間（/ })).toHaveCount(2);
  await expect(page.getByRole("button", { name: /^P\d はCPU（/ })).toHaveCount(2);
  await names.nth(0).fill("プレイヤー甲");
  await names.nth(1).fill("プレイヤー乙");
  await page.getByRole("button", { name: "対戦をはじめる（全3回戦）" }).click();

  // 1回戦の最初はテーマのカットイン。閉じると、人間が2人いるので手札を隠す画面から
  await expect(cutin(page)).toBeVisible();
  await closeCutin(page);
  await expect(page.getByRole("heading", { name: "端末を プレイヤー甲 さん に渡してください" })).toBeVisible();
  await expect(page.getByRole("button", { name: "プレイヤー甲 です。手札を見る" })).toBeVisible();
  await expect(roundNow(page)).toHaveText("第1回戦／全3回戦");

  let revealText = "";
  const { jokers } = await playLocalMultiToFinal(page, {
    jokerRound: 1,
    onScreen: async (kind, p) => { if (kind === "reveal") revealText += "\n" + await p.getByRole("main").innerText(); }
  });
  // 人間2人が1回戦で JOKER を出し、全員の回答の画面に出た
  expect(jokers).toBe(2);
  expect(revealText).toContain("👑 E2E ジョーカー 1");
  expect(revealText).toContain("👑 E2E ジョーカー 2");

  // 最終結果：4人の順位と余った手札
  await expect(page.getByText(/👑 総合優勝：/)).toBeVisible();
  for (const name of ["プレイヤー甲", "プレイヤー乙", "CPU B", "CPU C"]) {
    await expect(page.getByText(`${name} の余り手札`, { exact: false })).toBeVisible();
  }
  // 順位は4人分。同点は同じ順位になる（例：1位・2位・2位・2位）ので、4位があるとは限らない
  const ranks = page.getByRole("list", { name: "順位" }).getByRole("listitem");
  await expect(ranks).toHaveCount(4);
  await expect(ranks.first()).toContainText("👑 1位");
  const rankNumbers = (await ranks.allInnerTexts()).map(t => Number((/(\d)位/.exec(t) || [])[1]));
  expect(rankNumbers.every(r => r >= 1 && r <= 4)).toBe(true);
  expect(rankNumbers).toEqual([...rankNumbers].sort((a, b) => a - b));
  await expect(page.getByRole("button", { name: "もう一度遊ぶ" })).toBeVisible();
  await clickUntil(page.getByRole("button", { name: "タイトルに戻る" }), () => localTitle(page).isVisible());
});
