// オンライン版：部屋を作る → 招待 URL で参加 → ホストが設定 → 自作カード → 3回戦 → 最終結果 → もう一度
import { test, expect } from "../support/test.js";
import { ONLINE_URL } from "../support/urls.js";
import {
  createRoom, finalBanner, handHeading, inviteUrl, jokerCard, joinByInvite, playToFinal,
  roomCodeLocator, startGame, submitCustomCards
} from "../support/online.js";

test.use({ baseURL: ONLINE_URL });

test("2人で部屋を作って参加し、N長2短・JOKER・CPU・自作カードで3回戦を最後まで遊び、もう一度でロビーへ戻る", async ({ page: host, newPlayer, guard }) => {
  const code = await createRoom(host, "ホスト太郎");
  const url = await inviteUrl(host, guard);
  expect(url).toBe(`${ONLINE_URL}/?r=${code}`);

  const guest = await newPlayer();
  await joinByInvite(guest, url, "ゲスト花子");
  await expect(roomCodeLocator(guest)).toHaveText(code);
  await expect(host.getByText("参加者（2 / 4）")).toBeVisible();
  await expect(host.getByText("ゲスト花子", { exact: true })).toBeVisible();

  // ホストが設定する（ゲストは設定のボタンを押せない）
  await expect(guest.getByRole("button", { name: "N長2短（ブラックジャック）" })).toBeDisabled();
  await expect(guest.getByRole("button", { name: "対戦をはじめる（3回戦）" })).toHaveCount(0);
  await host.getByRole("button", { name: "N長2短（ブラックジャック）" }).click();
  await host.getByRole("button", { name: "ON", exact: true }).click();
  await host.getByRole("button", { name: "＋ CPU を入れる" }).click();
  for (const p of [host, guest]) {
    await expect(p.getByText("参加者（3 / 4）")).toBeVisible();
    await expect(p.getByText("CPU A", { exact: true })).toBeVisible();
  }

  // 自作カード（対戦の前に毎回ある段。設定の ON/OFF は無い）
  await startGame(host);
  await submitCustomCards(host, [
    { kind: "strength", text: "E2Eホストの自作長所" },
    { kind: "flaw", text: "E2Eホストの自作短所" }
  ]);
  // 出したカードが確認画面に並ぶことは、下の試験で別に確かめる
  await submitCustomCards(guest, [{ kind: "strength", text: "E2Eゲストの自作長所" }]);

  // 1回戦：自作の短所が先に出る。N長2短なので2枚目の短所は伏せてあり、JOKER が手札にある
  for (const p of [host, guest]) {
    await expect(handHeading(p)).toBeVisible();
    await expect(p.getByText("Round 1 / 3", { exact: true })).toBeVisible();
    await expect(p.getByText("E2Eホストの自作短所", { exact: true })).toBeVisible();
    await expect(p.getByText("✍️ ホスト太郎 作", { exact: true }).first()).toBeVisible(); // 短所の札（手札にも出ることがある）
    await expect(p.getByText("◆ 短所 ②（裏向き） ◆")).toBeVisible();
    await expect(jokerCard(p)).toHaveCount(1);
  }

  // 3回戦を最後まで。見た画面の文字を集めて、自作カードと JOKER が対戦に出たことを確かめる
  let seen = "";
  const onScreen = async (kind, p) => { seen += "\n" + await p.getByRole("main").innerText(); };
  await Promise.all([
    playToFinal(host, { jokerRounds: { 1: "E2Eホストのジョーカー" }, onScreen }),
    playToFinal(guest, { onScreen })
  ]);
  expect(seen).toContain("E2Eホストのジョーカー");
  expect(seen).toContain("E2Eホストの自作長所");
  expect(seen).toContain("E2Eゲストの自作長所");

  // 最終結果
  for (const p of [host, guest]) {
    await expect(finalBanner(p)).toBeVisible();
    await expect(p.getByText(/1位$/).first()).toBeVisible();
    for (const name of ["ホスト太郎", "ゲスト花子", "CPU A"]) {
      await expect(p.getByText(`${name} の余り手札`, { exact: false })).toBeVisible();
    }
  }
  await expect(guest.getByText("もう一度遊ぶかはホストが決めます")).toBeVisible();

  // もう一度 → 同じ部屋のロビーへ（設定と参加者はそのまま）
  await host.getByRole("button", { name: "もう一度（同じ部屋で）" }).click();
  await expect(host.getByRole("button", { name: "対戦をはじめる（3回戦）" })).toBeVisible();
  await expect(guest.getByText("ホストが始めるのを待っています…")).toBeVisible();
  for (const p of [host, guest]) {
    await expect(roomCodeLocator(p)).toHaveText(code);
    await expect(p.getByText("参加者（3 / 4）")).toBeVisible();
  }
});

// 2026-12-12 に見つけた不具合（確認画面に常に「自作カードなしで参加します」と出た）の回帰試験。
// 確認画面は、ほかの人がまだ出していない間だけ出る（最後の1人が出すと、すぐ長所を選ぶ段へ進む）。
// CPU はすぐ出し終えるので、もう1人の人間（ゲスト）が出す前のホストの画面で確かめる。
test("自作カードを出すと、確認画面に出したカードが並ぶ", async ({ page: host, newPlayer, guard }) => {
  await createRoom(host, "確認画面");
  const url = await inviteUrl(host, guard);
  const guest = await newPlayer();
  await joinByInvite(guest, url, "確認ゲスト");
  await expect(host.getByText("参加者（2 / 4）")).toBeVisible();
  await startGame(host);
  await submitCustomCards(host, [
    { kind: "strength", text: "E2E確認の自作長所" },
    { kind: "flaw", text: "E2E確認の自作短所" }
  ]);
  await expect(host.getByText("✅ 提出しました")).toBeVisible();
  await expect(host.getByText("長所：E2E確認の自作長所", { exact: true })).toBeVisible();
  await expect(host.getByText("短所：E2E確認の自作短所", { exact: true })).toBeVisible();
  await expect(host.getByText("自作カードなしで参加します")).toHaveCount(0);

  // 出さなかった人の確認画面には「なし」と出る。最後の1人が出したので、両方とも長所を選ぶ段へ進む
  await submitCustomCards(guest, null);
  for (const p of [host, guest]) await expect(handHeading(p)).toBeVisible();
});
