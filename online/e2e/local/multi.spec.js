// 1台で遊ぶ版：対戦モード（1台を回して4人。人間2人＋CPU 2人・N長2短・JOKER）を最後まで
import { test, expect } from "../support/test.js";
import { LOCAL_URL } from "../support/urls.js";
import { localTitle, openLocalTitle, playLocalMultiToFinal } from "../support/local.js";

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
  await page.getByRole("button", { name: "CPU", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "人間", exact: true })).toHaveCount(2);
  await names.nth(0).fill("プレイヤー甲");
  await names.nth(1).fill("プレイヤー乙");
  await page.getByRole("button", { name: "対戦をはじめる（3回戦）" }).click();

  // 1回戦の最初は、人間が2人いるので手札を隠す画面から
  await expect(page.getByText("プレイヤー甲 の番です")).toBeVisible();
  await expect(page.getByText("Round 1 / 3", { exact: true })).toBeVisible();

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
  await expect(page.getByText(/^(👑 )?4位$/)).toHaveCount(1);
  await expect(page.getByRole("button", { name: "もう一度遊ぶ" })).toBeVisible();
  await page.getByRole("button", { name: "タイトルに戻る" }).click();
  await expect(localTitle(page)).toBeVisible();
});
