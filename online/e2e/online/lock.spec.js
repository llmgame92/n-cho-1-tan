// オンライン版：部屋の鍵（ホストの「🔒 新しい人を入れない」）。
//   ・ロビーでも対戦中でも、ホストだけが切り替えられる（aria-pressed・44px 以上）。ほかの人には鍵がかかっていることを出す
//   ・鍵の間に新しい人が入ろうとすると、理由を出してタイトルへ戻る（4005。自動ではつなぎ直さない）
//   ・鍵の間も、もう入っている人は合言葉で戻れる（再読み込み）
//   ・CSP の違反が出ない
import { test, expect } from "../support/test.js";
import { ONLINE_URL } from "../support/urls.js";

// screenshot は取らない：WebKit では Playwright の撮影がページへ style を差し込み、この画面の CSP（style-src）に断られて
// 「Refused to apply a stylesheet」がコンソールに出る（画面のせいではない）。guard がそれを失敗として数えてしまうため
test.use({ baseURL: ONLINE_URL, screenshot: "off" });

const LOCKED_NOTE = "ホストが鍵をかけています（新しい人は入れません）";
const LOCKED_REASON = "この部屋には、いま新しい人は入れません（ホストが鍵をかけています）";
const titleHeading = page => page.getByRole("heading", { name: "N長1短 online", exact: true });
const lockButton = page => page.getByRole("button", { name: /新しい人を入れない/ });
const waitingText = page => page.getByText("ホストが始めるのを待っています…");

async function watchCsp(page) {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", e => { window.__cspViolations.push(e.violatedDirective + " " + e.blockedURI); });
  });
}
const cspViolations = page => page.evaluate(() => window.__cspViolations || []);

async function openAndName(page, path, name) {
  await page.goto(path);
  await expect(titleHeading(page)).toBeVisible();
  await page.getByLabel(/あなたの名前/).fill(name);
}

test("ホストが鍵をかけると新しい人は入れず理由が出る。もう入っている人は戻れ、対戦中も切り替えられる", async ({ page: host, newPlayer }) => {
  await watchCsp(host);
  await openAndName(host, "/", "鍵ホスト");
  await host.getByRole("button", { name: "部屋を作る", exact: true }).click();
  await expect(lockButton(host)).toHaveAttribute("aria-pressed", "false");
  const code = (await host.locator(".room-code [aria-hidden]").textContent()).trim();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
  const box = await lockButton(host).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);

  const guest = await newPlayer();
  await watchCsp(guest);
  await openAndName(guest, "/?r=" + code, "鍵ゲスト");
  await guest.getByRole("button", { name: "部屋に入る", exact: true }).click();
  await expect(waitingText(guest)).toBeVisible();
  await expect(lockButton(guest)).toHaveCount(0);
  await expect(guest.getByText(LOCKED_NOTE)).toHaveCount(0);

  // 鍵をかける
  await lockButton(host).click();
  await expect(lockButton(host)).toHaveAttribute("aria-pressed", "true");
  await expect(guest.getByText(LOCKED_NOTE)).toBeVisible();

  // 3人目は入れない：理由を出してタイトルへ戻り、そのまま（自動ではつなぎ直さない）
  const third = await newPlayer();
  await watchCsp(third);
  await openAndName(third, "/?r=" + code, "三人目");
  await third.getByRole("button", { name: "部屋に入る", exact: true }).click();
  await expect(third.getByText(LOCKED_REASON).first()).toBeVisible();
  await expect(titleHeading(third)).toBeVisible();
  await third.waitForTimeout(2500);
  await expect(titleHeading(third)).toBeVisible();
  await expect(host.getByText("三人目", { exact: true })).toHaveCount(0);

  // もう入っている人は、鍵の間も合言葉で戻れる
  await guest.reload();
  await expect(waitingText(guest)).toBeVisible();
  await expect(guest.getByText(LOCKED_NOTE)).toBeVisible();

  // 対戦中も切り替えられる
  await host.getByRole("button", { name: "対戦をはじめる（全3回戦）" }).click();
  await expect(host.getByRole("heading", { name: "自作カードを入れよう" })).toBeVisible();
  await expect(lockButton(host)).toHaveAttribute("aria-pressed", "true");
  await expect(guest.getByText(LOCKED_NOTE)).toBeVisible();
  await lockButton(host).click();
  await expect(lockButton(host)).toHaveAttribute("aria-pressed", "false");
  await expect(guest.getByText(LOCKED_NOTE)).toHaveCount(0);

  for (const p of [host, guest, third]) expect(await cspViolations(p)).toEqual([]);
});
