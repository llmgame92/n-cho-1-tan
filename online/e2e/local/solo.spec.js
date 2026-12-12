// 1台で遊ぶ版：ソロモード（お題に答える → 結果の画像ができる）と、ルールの説明
import { test, expect } from "../support/test.js";
import { LOCAL_URL } from "../support/urls.js";
import { clickUntil, closeCutin, cutin, jokerCard, jokerInput, localTitle, openLocalTitle, selectHandCard, usableHandCards } from "../support/local.js";

test.use({ baseURL: LOCAL_URL });

test("くわしいルールの説明が開いて閉じる（タイトルと、遊び方ガイドの最後から）", async ({ page }) => {
  await openLocalTitle(page);
  const dialog = page.getByRole("dialog", { name: "◆ N長1短ゲームのくわしいルール" });
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "📖 くわしいルール" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("追加ルール・勝敗")).toBeVisible();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(dialog).toBeHidden();
  // 上のバーの「🔰 遊び方」→ ガイドの最後のページ →「くわしいルール」
  await page.getByRole("button", { name: "🔰 遊び方", exact: true }).click();
  const guide = page.getByRole("dialog", { name: "🔰 遊び方ガイド" });
  await expect(guide).toBeVisible();
  for (let i = 0; i < 3; i++) await guide.getByRole("button", { name: "次へ" }).click();
  await guide.getByRole("button", { name: "📖 くわしいルール" }).click();
  await expect(guide).toBeHidden();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(dialog).toBeHidden();
});

test("ソロモード：N長2短・JOKER で答えを出し、2枚目の短所をめくって、結果の画像ができる", async ({ page }) => {
  await openLocalTitle(page);
  await page.getByRole("button", { name: "N長2短（ブラックジャック）" }).click();
  await page.getByRole("button", { name: "ON", exact: true }).click();
  await page.getByRole("button", { name: "ソロモードをはじめる" }).click();
  await closeCutin(page);

  await expect(page.getByText("手札10枚から相殺できる長所を選択")).toBeVisible();
  await expect(page.getByText("◆ 短所 ②（裏向き） ◆")).toBeVisible();
  await expect(jokerCard(page)).toHaveCount(1);

  // JOKER（自由に書く長所）と、選べる長所を1枚
  await selectHandCard(jokerCard(page));
  await jokerInput(page).fill("E2Eソロのジョーカー");
  const extra = (await usableHandCards(page).count()) > 0 ? 1 : 0;
  if (extra) await selectHandCard(usableHandCards(page).first());
  const n = 1 + extra;
  await page.getByRole("button", { name: `この${n}枚で提出する` }).click();

  // 結果
  await expect(page.getByText(`出した長所（${n}枚）`, { exact: true })).toBeVisible();
  await expect(page.getByText("👑 E2Eソロのジョーカー")).toBeVisible();
  const img = page.getByRole("img", { name: "N長1短ゲーム リザルト画像" });
  await expect(img).toHaveAttribute("src", /^data:image\/png;base64,/);
  await expect.poll(() => img.evaluate(el => el.complete ? [el.naturalWidth, el.naturalHeight] : null)).toEqual([1200, 630]);

  // 2枚目の短所をめくると、画像と投稿文に入る
  const beforeReveal = await img.getAttribute("src");
  const reveal = page.getByRole("button", { name: "🃏 2つ目の短所をめくる" });
  await clickUntil(reveal, async () => (await reveal.count()) === 0 || (await reveal.isDisabled()) || (await img.getAttribute("src")) !== beforeReveal);
  // 対戦・オンライン版と同じ、めくる演出（裏向きのまま → めくって表）。タップで先へ進めて閉じる
  await expect(cutin(page).locator("..")).toContainText("伏せられた短所②をオープン…");
  await closeCutin(page);
  await expect.poll(() => img.getAttribute("src")).not.toBe(beforeReveal);
  await page.getByText("投稿テキストを確認").click();
  await expect(page.getByText(/短所②：/)).toBeVisible();

  // ひと言コメントを入れると画像と投稿文が作り直される
  const beforeComment = await img.getAttribute("src");
  await page.getByLabel("ひと言コメント（画像と𝕏投稿に反映）").fill("E2Eのひと言");
  await expect(page.getByText("7 / 80")).toBeVisible();
  await expect.poll(() => img.getAttribute("src")).not.toBe(beforeComment);
  await expect(page.getByText(/「E2Eのひと言」/)).toBeVisible();

  // 画像を保存するリンク（押すとダウンロードが始まるので、中身だけ確かめる）
  const save = page.getByRole("link", { name: "画像を保存（PNG）" });
  await expect(save).toHaveAttribute("href", /^data:image\/png;base64,/);
  await expect(save).toHaveAttribute("download", /\.png$/);

  // 別のお題 → タイトルへ
  await page.getByRole("button", { name: "別のお題で遊ぶ" }).click();
  await closeCutin(page);
  await expect(page.getByText("手札10枚から相殺できる長所を選択")).toBeVisible();
  await page.getByRole("button", { name: "← タイトル" }).click();
  await expect(localTitle(page)).toBeVisible();
});
