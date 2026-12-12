// オンライン版：再読み込み・タブを閉じて招待 URL で開き直したときの復帰。
// 部屋に入ると、名前と「部屋に戻るための合言葉」がブラウザに保存され、同じ URL を開くと同じ人として戻る。
import { test, expect } from "../support/test.js";
import { ONLINE_URL } from "../support/urls.js";
import {
  chooseAndSubmit, createRoom, handHeading, inviteUrl, joinByInvite, startGame, submitCustomCards, voteButtons
} from "../support/online.js";

test.use({ baseURL: ONLINE_URL });

test("ロビーと対戦中の再読み込み、タブを閉じて招待 URL で開き直しても、同じ人として戻れる", async ({ page: host, newPlayer, guard }) => {
  // Firefox は、WebSocket がつながったまま読み込み直すと「接続が中断された」とコンソールに出す（ブラウザの仕様）
  guard.allowConsoleError(/was interrupted while the page was loading/);

  await createRoom(host, "ホスト復帰");
  const url = await inviteUrl(host, guard);
  let guest = await newPlayer();
  const guestContext = guest.context();
  await joinByInvite(guest, url, "ゲスト復帰");
  await expect(host.getByText("参加者（2 / 4）")).toBeVisible();

  // ロビーで再読み込み → 名前を聞かれずに同じ席へ戻る（人数は増えない）
  await guest.reload();
  await expect(guest.getByText("ホストが始めるのを待っています…")).toBeVisible();
  await expect(guest.getByText("ゲスト復帰", { exact: true })).toBeVisible();
  await expect(host.getByText("参加者（2 / 4）")).toBeVisible();
  await expect(host.getByText("ゲスト復帰2")).toHaveCount(0);

  await host.getByRole("button", { name: "＋ CPU を入れる" }).click();
  await startGame(host);
  await submitCustomCards(host, null);
  await submitCustomCards(guest, null);
  await expect(handHeading(guest)).toBeVisible();
  const handBefore = await guest.getByRole("button", { name: /^長所/ }).allInnerTexts();

  // 対戦中に再読み込み → 同じ回戦・同じ手札に戻る
  await guest.reload();
  await expect(handHeading(guest)).toBeVisible();
  await expect(guest.getByText("Round 1 / 3", { exact: true })).toBeVisible();
  expect((await guest.getByRole("button", { name: /^長所/ }).allInnerTexts()).sort()).toEqual(handBefore.sort());
  await expect(host.getByText("（切断中）")).toHaveCount(0);

  await chooseAndSubmit(host);
  await chooseAndSubmit(guest);
  await expect(voteButtons(guest).first()).toBeVisible();

  // タブを閉じる → ホストの画面に「切断中」
  await guest.close();
  await expect(host.getByText("（切断中）")).toBeVisible();

  // 同じブラウザで招待 URL を開き直す → 投票の画面に戻り、続きを遊べる
  guest = await guestContext.newPage();
  await guest.goto(url);
  await expect(voteButtons(guest).first()).toBeVisible();
  await expect(host.getByText("（切断中）")).toHaveCount(0);
  await expect(guest.getByText("ゲスト復帰2")).toHaveCount(0);
  await voteButtons(guest).first().click();
  await voteButtons(host).first().click();
  for (const p of [host, guest]) {
    await expect(p.getByRole("heading", { name: /^◆ 開票結果（全\d+票）$/ })).toBeVisible();
  }
});
