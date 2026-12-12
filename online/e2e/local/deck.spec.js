// 1台で遊ぶ版：デッキ編集（追加・外す・戻す・削除・デッキ不足の警告）と、デッキの共有 URL
import { test, expect } from "../support/test.js";
import { LOCAL_URL, OFFICIAL_LOCAL_ORIGIN, ONLINE_URL } from "../support/urls.js";
import {
  addDeckCard, deckButton, deckCounts, deckDialog, deckRow, deckTab, firstRemovableCard, localTitle, openDeck,
  openLocalTitle
} from "../support/local.js";
import { createRoom } from "../support/online.js";

test.use({ baseURL: LOCAL_URL });

test("デッキ編集：カードを追加・外す・戻す・削除でき、読み込み直しても残る", async ({ page }) => {
  await openLocalTitle(page);
  const start = await deckCounts(page);
  const dialog = await openDeck(page);
  await expect(deckTab(dialog, "flaws", start.flaws)).toBeVisible();

  // 短所を1枚足す
  await addDeckCard(dialog, "flaws", "E2Eで足した短所");
  await expect(page.getByText("「E2Eで足した短所」を追加しました")).toBeVisible();
  await expect(deckTab(dialog, "flaws", start.flaws + 1)).toBeVisible();
  await expect(dialog.getByText("追加したカード（1枚）")).toBeVisible();
  await expect(deckRow(dialog, "E2Eで足した短所")).toContainText("追加");
  // 同じカードは足せない
  await addDeckCard(dialog, "flaws", "E2Eで足した短所");
  await expect(page.getByText("同じカードがすでにあります")).toBeVisible();
  await expect(deckTab(dialog, "flaws", start.flaws + 1)).toBeVisible();

  // 初期カードを外す → 戻す
  const card = await firstRemovableCard(dialog);
  await deckRow(dialog, card).getByRole("button", { name: "外す", exact: true }).click();
  await expect(deckTab(dialog, "flaws", start.flaws)).toBeVisible();
  await expect(deckRow(dialog, card).getByRole("button", { name: "戻す", exact: true })).toBeVisible();
  await deckRow(dialog, card).getByRole("button", { name: "戻す", exact: true }).click();
  await expect(deckTab(dialog, "flaws", start.flaws + 1)).toBeVisible();

  // 長所のタブ：HTML を書いたカードも文字のまま入り、削除できる
  const html = "<img src=x onerror=alert(1)>";
  await deckTab(dialog, "strengths", start.strengths).click();
  await addDeckCard(dialog, "strengths", html);
  await expect(deckTab(dialog, "strengths", start.strengths + 1)).toBeVisible();
  await expect(dialog.getByText(html, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.querySelectorAll('img[src="x"], [onerror]').length)).toBe(0);
  await deckRow(dialog, html).getByRole("button", { name: "削除", exact: true }).click();
  await expect(deckTab(dialog, "strengths", start.strengths)).toBeVisible();

  // 閉じるとタイトルの枚数が変わり、読み込み直しても残る（このブラウザに保存）
  await dialog.getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(deckDialog(page)).toBeHidden();
  await expect(deckButton(page)).toHaveText(`🃏 デッキ編集（短所${start.flaws + 1}・長所${start.strengths}）`);
  await page.reload();
  await expect(deckButton(page)).toHaveText(`🃏 デッキ編集（短所${start.flaws + 1}・長所${start.strengths}）`);
});

test("デッキ不足：対戦4人に長所が足りないと警告が出て始められず、足りれば始められる", async ({ page }) => {
  await openLocalTitle(page);
  await page.getByRole("button", { name: "対戦モード（2〜4人）" }).click(); // 既定は4人。長所は 10枚 × 4人 = 40枚 要る
  const start = await deckCounts(page);
  const dialog = await openDeck(page);
  await deckTab(dialog, "strengths", start.strengths).click();
  const removeButtons = dialog.getByRole("button", { name: "外す", exact: true });
  for (let n = start.strengths; n > 39; n--) {
    await removeButtons.first().click();
    await expect(deckTab(dialog, "strengths", n - 1)).toBeVisible();
  }
  const warning = dialog.getByText("今の設定ではデッキが足りません（長所があと1枚必要です）");
  await expect(warning).toBeVisible();
  await dialog.getByRole("button", { name: "閉じる", exact: true }).click();

  await page.getByRole("button", { name: "対戦をはじめる（3回戦）" }).click();
  await expect(page.getByText("デッキが足りません（長所があと1枚必要です）", { exact: true })).toBeVisible(); // トースト
  await expect(localTitle(page)).toBeVisible();

  // 1枚戻すと警告が消え、始められる
  await openDeck(page);
  await dialog.getByRole("button", { name: "戻す", exact: true }).first().click();
  await expect(deckTab(dialog, "strengths", 40)).toBeVisible();
  await expect(warning).toHaveCount(0);
  await dialog.getByRole("button", { name: "閉じる", exact: true }).click();
  await page.getByRole("button", { name: "対戦をはじめる（3回戦）" }).click();
  await expect(page.getByRole("button", { name: /^この\d+枚で決定する$/ })).toBeVisible();
});

// 共有 URL を作るまで（A さん）。デッキを変えて「このデッキを共有」を押し、共有シートに渡された URL を返す
async function makeSharedDeck(page, guard) {
  await openLocalTitle(page);
  const start = await deckCounts(page);
  const dialog = await openDeck(page);
  await addDeckCard(dialog, "flaws", "E2E共有の短所");
  await deckTab(dialog, "strengths", start.strengths).click();
  await addDeckCard(dialog, "strengths", "E2E共有の長所");
  const removed = await firstRemovableCard(dialog);
  await deckRow(dialog, removed).getByRole("button", { name: "外す", exact: true }).click();
  await expect(deckTab(dialog, "strengths", start.strengths)).toBeVisible();
  const shared = await guard.captureShare(page, () => dialog.getByRole("button", { name: "🔗 このデッキを共有（URL を作る）" }).click());
  expect(shared.url).toMatch(new RegExp("^" + OFFICIAL_LOCAL_ORIGIN.replace(/\./g, "\\.") + "/#deck=[zj][A-Za-z0-9_-]+$"));
  expect(shared.text).toContain(`短所${start.flaws + 1}・長所${start.strengths}`);
  return { url: shared.url, flaws: start.flaws + 1, strengths: start.strengths, removed };
}

test("デッキの共有 URL：書き出したデッキを、別のブラウザで読み込むと同じデッキになる", async ({ page, newPlayer, guard }) => {
  const deck = await makeSharedDeck(page, guard);

  // B さん：共有 URL（公開中のサイトの URL）の #deck= 以降を、手元の1台版で開く
  const other = await newPlayer();
  const confirms = [];
  other.on("dialog", d => { confirms.push(d.message()); d.accept(); });
  await other.goto(LOCAL_URL + "/" + new URL(deck.url).hash);
  await expect(other.getByText("共有されたデッキを読み込みました")).toBeVisible();
  expect(confirms).toHaveLength(1);
  expect(confirms[0]).toContain(`短所${deck.flaws}枚・長所${deck.strengths}枚（追加カード2枚）`);
  await expect(other).toHaveURL(LOCAL_URL + "/"); // 読み込んだら URL から #deck= を消す
  await expect(deckButton(other)).toHaveText(`🃏 デッキ編集（短所${deck.flaws}・長所${deck.strengths}）`);

  const dialog = await openDeck(other);
  await expect(deckRow(dialog, "E2E共有の短所")).toContainText("追加");
  await deckTab(dialog, "strengths", deck.strengths).click();
  await expect(deckRow(dialog, "E2E共有の長所")).toContainText("追加");
  await expect(deckRow(dialog, deck.removed).getByRole("button", { name: "戻す", exact: true })).toBeVisible();
});

test("デッキの共有 URL：読み込みを断ると、今のデッキのまま", async ({ page, newPlayer, guard }) => {
  const deck = await makeSharedDeck(page, guard);
  const other = await newPlayer();
  other.on("dialog", d => d.dismiss());
  await openLocalTitle(other);
  const before = await deckButton(other).textContent();
  await other.goto(LOCAL_URL + "/" + new URL(deck.url).hash);
  await expect(other).toHaveURL(LOCAL_URL + "/");
  await expect(deckButton(other)).toHaveText(before);
});

test("デッキの共有 URL を、オンライン版の部屋で読み込める", async ({ page, newPlayer, guard }) => {
  const deck = await makeSharedDeck(page, guard);
  const host = await newPlayer();
  await createRoom(host, "共有デッキ", { url: ONLINE_URL + "/" });
  await expect(host.getByText(/^標準デッキ（短所\d+・長所\d+）/)).toBeVisible();
  await host.getByPlaceholder("共有デッキの URL を貼り付け").fill(deck.url);
  await host.getByRole("button", { name: "読み込む", exact: true }).click();
  await expect(host.getByText(`🃏 共有デッキ（短所${deck.flaws}・長所${deck.strengths}）`)).toBeVisible();
  await host.getByRole("button", { name: "標準に戻す" }).click();
  await expect(host.getByText(/^標準デッキ（短所\d+・長所\d+）/)).toBeVisible();
});
