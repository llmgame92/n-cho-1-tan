// オンライン版：人が入れた文（名前・自作カード）に HTML を入れても、要素にならず文字のまま出ること。
import { test, expect } from "../support/test.js";
import { ONLINE_URL } from "../support/urls.js";
import {
  createRoom, handHeading, inviteUrl, joinByInvite, startGame, submitCustomCards
} from "../support/online.js";

test.use({ baseURL: ONLINE_URL });

// 名前は12文字まで、自作カードは30文字まで（core/src/limits.js）に収まる形にする
const HOST_NAME = "<img src=x>";
const GUEST_NAME = "<b>XSS</b>";
const STRENGTH = "<img src=x onerror=alert(1)>";
const FLAW = "<svg onload=alert(2)>";

// ページの中に、入れた文から作られた要素が無いか
const injectedCount = page => page.evaluate(() =>
  document.querySelectorAll('img[src="x"], svg[onload], [onerror], [onload], b').length);

test("名前と自作カードに HTML を入れても要素にならず、文字のまま表示される", async ({ page: host, newPlayer, guard }) => {
  const dialogs = [];
  const watchDialogs = p => p.on("dialog", d => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
  watchDialogs(host);

  await createRoom(host, HOST_NAME);
  const url = await inviteUrl(host, guard);
  const guest = await newPlayer();
  watchDialogs(guest);
  await joinByInvite(guest, url, GUEST_NAME);

  // ロビー：名前が文字のまま並ぶ
  for (const p of [host, guest]) {
    await expect(p.getByText(HOST_NAME, { exact: true })).toBeVisible();
    await expect(p.getByText(GUEST_NAME, { exact: true })).toBeVisible();
    expect(await injectedCount(p)).toBe(0);
  }

  // 2人だけで始めると、ホストの自作の長所は必ずゲストの手札に入り、自作の短所は1回戦のお題になる
  await startGame(host);
  await submitCustomCards(host, [{ kind: "strength", text: STRENGTH }, { kind: "flaw", text: FLAW }]);
  await submitCustomCards(guest, null);

  for (const p of [host, guest]) {
    await expect(handHeading(p)).toBeVisible();
    await expect(p.getByText(FLAW, { exact: true })).toBeVisible();
    await expect(p.getByText(`✍️ ${HOST_NAME} 作`, { exact: true }).first()).toBeVisible();
    expect(await injectedCount(p)).toBe(0);
  }
  await expect(guest.getByRole("button", { name: /^長所/ }).filter({ hasText: STRENGTH })).toHaveCount(1);

  expect(dialogs, "alert などのダイアログが出ていない").toEqual([]);
  // 要素になっていれば src=x を取りに行くので、その 404 も見張り（guard）が捕まえる
});
