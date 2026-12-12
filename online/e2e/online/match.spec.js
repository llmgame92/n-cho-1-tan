// オンライン版：ランダムマッチ。
// 待ち合わせ（Matchmaker）はサーバー全体で1つなので、ほかのプロジェクトの試験と同時に待つと組んでしまう。
// そこで「待ち行列に入ってから部屋が決まるまで」だけ、プロジェクトをまたいだロックで1つずつにする。
// 1人のときは20秒、2人以上のときは最初の人から12秒で始まる（core/src/matchmaker.js）。
import { test, expect } from "../support/test.js";
import { ONLINE_URL } from "../support/urls.js";
import { acquireLock } from "../support/lock.js";
import {
  customHeading, enterName, finalBanner, handHeading, openTitle, playToFinal, submitCustomCards, titleHeading
} from "../support/online.js";

test.use({ baseURL: ONLINE_URL });
// ロック待ち（ほかのプロジェクトの分）と待ち合わせの時間があるので長めにする
test.describe.configure({ timeout: 8 * 60_000 });

const startMatchButton = page => page.getByRole("button", { name: "ランダムマッチを始める" });
const queueHeading = page => page.getByRole("heading", { name: "対戦相手を探しています" });
const roomCodeOf = page => new URL(page.url()).searchParams.get("r");

test("1人で待つと CPU を足して始まり、最後まで遊んでタイトルへ戻れる", async ({ page }) => {
  await openTitle(page);
  await enterName(page, "ひとり待ち");
  const release = await acquireLock("matchmaker");
  try {
    await startMatchButton(page).click();
    await expect(queueHeading(page)).toBeVisible();
    await expect(page.getByText(/待っている人：1人/)).toBeVisible();
    await expect(customHeading(page)).toBeVisible({ timeout: 45_000 });
  } finally {
    release();
  }
  expect(roomCodeOf(page)).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);

  await submitCustomCards(page, null);
  await expect(handHeading(page)).toBeVisible();
  // 最低3人になるよう CPU が2人入る
  await expect(page.getByText("ひとり待ち", { exact: true })).toBeVisible();
  await expect(page.getByText("CPU A", { exact: true })).toBeVisible();
  await expect(page.getByText("CPU B", { exact: true })).toBeVisible();

  await playToFinal(page);
  await expect(finalBanner(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "もう一度ランダムマッチ" })).toBeVisible();
  await page.getByRole("button", { name: "タイトルに戻る" }).click();
  await expect(titleHeading(page)).toBeVisible();
});

test("2人が同時に待つと同じ部屋になる", async ({ page: a, newPlayer }) => {
  const b = await newPlayer();
  await openTitle(a);
  await enterName(a, "ペアA");
  await openTitle(b);
  await enterName(b, "ペアB");
  const release = await acquireLock("matchmaker");
  try {
    await Promise.all([startMatchButton(a).click(), startMatchButton(b).click()]);
    await expect(queueHeading(a)).toBeVisible();
    await expect(a.getByText(/待っている人：2人/)).toBeVisible();
    await expect(customHeading(a)).toBeVisible({ timeout: 45_000 });
    await expect(customHeading(b)).toBeVisible({ timeout: 45_000 });
  } finally {
    release();
  }
  expect(roomCodeOf(a)).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
  expect(roomCodeOf(b)).toBe(roomCodeOf(a));

  await submitCustomCards(a, null);
  await submitCustomCards(b, null);
  // 2人＋CPU 1人（最低3人）
  for (const p of [a, b]) {
    await expect(handHeading(p)).toBeVisible();
    await expect(p.getByText("ペアA", { exact: true })).toBeVisible();
    await expect(p.getByText("ペアB", { exact: true })).toBeVisible();
    await expect(p.getByText("CPU A", { exact: true })).toBeVisible();
    await expect(p.getByText("CPU B", { exact: true })).toHaveCount(0);
  }
});
