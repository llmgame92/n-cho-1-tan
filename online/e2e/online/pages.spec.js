// オンライン版：ルールの説明・免責事項（terms.html）・自分でホストする方法（selfhost.html）・お問い合わせ
import { test, expect } from "../support/test.js";
import { E2E_ADMIN_TOKEN, ONLINE_URL } from "../support/urls.js";
import { createRoom, openTitle, titleHeading } from "../support/online.js";

test.use({ baseURL: ONLINE_URL });

test("ルールの説明がタイトルと部屋の上のバーから開いて閉じる", async ({ page }) => {
  await openTitle(page);
  const dialog = page.getByRole("dialog", { name: "◆ N長1短 online の遊び方" });
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "📖 ルール説明" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("基本ルール")).toBeVisible();
  await expect(dialog.getByText("v0.0.1")).toBeVisible();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(dialog).toBeHidden();

  // 部屋の中では、上のバーの「遊び方」（絵文字は読み上げから外してあるので、名前は「遊び方」）でガイドを開き、
  // 最後の1枚の「くわしいルール」からルールの説明を開ける
  await createRoom(page, "ルール確認");
  await page.getByRole("banner").getByRole("button", { name: "遊び方", exact: true }).click();
  const guide = page.getByRole("dialog", { name: "遊び方ガイド" });
  await expect(guide).toBeVisible();
  for (let i = 0; i < 3; i++) await guide.getByRole("button", { name: "次へ", exact: true }).click();
  await expect(guide.getByText("STEP 4 / 4")).toBeVisible();
  await guide.getByRole("button", { name: /くわしいルール/ }).click();
  await expect(guide).toBeHidden();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(dialog).toBeHidden();
});

test("タイトルの下のリンクから免責事項と自分でホストする方法が開き、戻れる", async ({ page }) => {
  await openTitle(page);
  await page.getByRole("link", { name: "免責事項・データの扱い" }).click();
  await expect(page).toHaveURL(/\/terms(\.html)?$/); // wrangler の静的配信は .html を省いた URL へ転送する
  await expect(page.getByRole("heading", { name: "免責事項・データの扱い", level: 1 })).toBeVisible();
  // 表示しているサーバーの名前と、公式ではない旨
  await expect(page.getByText(new URL(ONLINE_URL).host, { exact: true })).toBeVisible();
  await expect(page.getByText(/ここは有志が立てたサーバー/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /^\d+\. お問い合わせ$/ })).toBeVisible();
  await page.getByRole("link", { name: "← N長1短 online へ" }).click();
  await expect(titleHeading(page)).toBeVisible();

  await page.getByRole("link", { name: "お問い合わせ", exact: true }).click();
  await expect(page).toHaveURL(/\/terms(\.html)?#contact$/);
  await expect(page.getByRole("heading", { name: /^\d+\. お問い合わせ$/ })).toBeInViewport();
  await page.goBack();
  await expect(titleHeading(page)).toBeVisible();

  await page.getByRole("link", { name: "🛠 自分でホストする" }).click();
  await expect(page).toHaveURL(/\/selfhost(\.html)?$/);
  await expect(page.getByRole("heading", { name: "自分でホストする方法", level: 1 })).toBeVisible();
  for (const h of ["どちらにしますか？", "準備（A・B 共通）", "A. 家の PC で立てる", "B. 自分の Cloudflare に置く", "使うときのお願い"]) {
    await expect(page.getByRole("heading", { name: h, level: 2 })).toBeVisible();
  }
  await page.getByRole("link", { name: "← N長1短 online へ" }).click();
  await expect(titleHeading(page)).toBeVisible();
});

test("お問い合わせを送ると、手元のサーバーの受付箱に届く", async ({ page, request }, testInfo) => {
  // 受付箱は1つの IP から1時間に5件までなので、プロジェクトごとに別の利用者（別の IP）として送る。
  // 本番では Cloudflare がこのヘッダを付け直すので、手元の試験でだけ意味を持つ。
  const n = Array.from(testInfo.project.name).reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 200, testInfo.retry * 37);
  await page.route("**/api/contact", route => route.continue({
    headers: { ...route.request().headers(), "cf-connecting-ip": "198.51.100." + (n + 1) }
  }));

  const message = `E2E の試験の送信（${testInfo.project.name}・${Date.now()}）`;
  await page.goto("/terms.html#contact");
  await page.getByLabel("種類").selectOption({ label: "不具合" });
  await page.getByLabel("内容（2000文字まで）").fill(message);
  await page.getByLabel("返信先（任意）").fill("e2e@example.invalid");
  await page.getByRole("button", { name: "送信する" }).click();
  await expect(page.getByRole("status")).toHaveText("送信しました。ありがとうございます。");
  await expect(page.getByLabel("内容（2000文字まで）")).toHaveValue("");

  // 運営者用の入口（試験用の合言葉）で、届いた中身を確かめる
  const res = await request.get(`${ONLINE_URL}/api/admin/inbox`, { headers: { Authorization: "Bearer " + E2E_ADMIN_TOKEN } });
  expect(res.ok()).toBeTruthy();
  const { items } = await res.json();
  // サーバーは NFKC で正規化して預かる（全角の括弧などは半角になる）
  const item = items.find(x => x.message === message.normalize("NFKC"));
  expect(item, "送った内容が受付箱にある").toBeTruthy();
  expect(item.topic).toBe("不具合");
  expect(item.reply).toBe("e2e@example.invalid");
});
