// オンライン版：はじめての人が迷わないための改善（docs/design/onboarding/DESIGN.md の A〜I）と、
// 残りの回戦の分を残させる上限・N長2短の2枚目をめくる演出・JOKER を投票まで明かさないこと。
import { test, expect } from "../support/test.js";
import { ONLINE_URL } from "../support/urls.js";
import {
  castVote, createRoom, cutinSkip, handHeading, inviteUrl, joinByInvite, playToFinal, readyButton, roundLabel,
  startGame, submitButton, submitCustomCards, usableHandCards, voteButtons, voteChoices, jokerCard, jokerInput, dismissCutins
} from "../support/online.js";

test.use({ baseURL: ONLINE_URL });

const guideDialog = page => page.getByRole("dialog", { name: "🔰 遊び方ガイド" });
const selectHint = page => page.getByText(/許せる長所をタップ/);
const cutin = page => page.locator("#cutin");
// テーマの行：短所のカードの外にあり、1行に収まって（折り返さず）、はみ出していない（省略もしない）
const oneLineOutsideFlaw = el => {
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
  return !el.closest(".flaw-mini") && el.getBoundingClientRect().height < lh * 1.6 && el.scrollWidth <= el.clientWidth + 1;
};

// 1人＋CPU 3人の部屋で、自作カードを入れずに長所を選ぶ段階まで進める（opts.rule：N長2短、opts.joker：JOKER）
async function soloToSelect(page, { rule, joker, waitCutin = true } = {}) {
  await createRoom(page, "ホスト");
  if (rule) await page.getByRole("button", { name: "N長2短（ブラックジャック）" }).click();
  if (joker) await page.getByRole("button", { name: "ON", exact: true }).click();
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "＋ CPU を入れる" }).click();
    await expect(page.getByText(`参加者（${i + 2} / 4）`)).toBeVisible();
  }
  await startGame(page);
  await submitCustomCards(page, null);
  await expect(handHeading(page)).toBeVisible();
  if (waitCutin) await dismissCutins(page);
}

test("遊び方ガイド：初めて開いたときだけ自動で出て、閉じたら次からは出ない。4枚を行き来でき、上の帯の「遊び方」から開ける", async ({ page }) => {
  await page.addInitScript(() => { try { if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.removeItem("n1on.guide.seen"); } } catch (e) { /* noop */ } });
  await page.goto("/");
  const g = guideDialog(page);
  await expect(g).toBeVisible();
  await expect(g.getByText("STEP 1 / 4")).toBeVisible();
  await expect(g.getByText(/全3回戦/)).toBeVisible();
  await expect(g.getByRole("button", { name: "戻る" })).toBeDisabled();
  await g.getByRole("button", { name: "次へ" }).click();
  await expect(g.getByText("STEP 2 / 4")).toBeVisible();
  await g.getByRole("button", { name: "戻る" }).click();
  await expect(g.getByText("STEP 1 / 4")).toBeVisible();
  // 見出し「🔰 遊び方ガイド」と STEP は、最後の1枚でも切れずに見える（中身だけがスクロールする。1台版と同じ枠）
  for (let i = 0; i < 3; i++) await g.getByRole("button", { name: "次へ" }).click();
  await expect(g.getByRole("heading", { name: "🔰 遊び方ガイド" })).toBeInViewport({ ratio: 1 });
  await expect(g.getByText("STEP 4 / 4")).toBeInViewport({ ratio: 1 });
  await expect(g.getByRole("button", { name: "はじめる" })).toBeInViewport({ ratio: 1 });
  await expect(g.getByText(/1：テーマと短所/)).toHaveCount(0);
  await g.getByRole("button", { name: "遊び方ガイドを閉じる" }).click();
  await expect(g).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("n1on.guide.seen"))).toBe("1");
});

test.describe("初めての人", () => {
  test.use({ firstVisit: true });

  test("遊び方ガイド：開き直すと自動では出ない。タイトルの入口からは何度でも開ける", async ({ page }) => {
    await page.goto("/");
    const g = guideDialog(page);
    await expect(g).toBeVisible();
    for (let i = 0; i < 3; i++) await g.getByRole("button", { name: "次へ" }).click();
    await g.getByRole("button", { name: "はじめる" }).click();
    await expect(g).toBeHidden();
    await page.reload();
    await expect(page.getByRole("heading", { name: "N長1短 online", exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(g).toBeHidden();
    await page.getByRole("button", { name: /はじめての人へ/ }).click();
    await expect(g).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(g).toBeHidden();
  });

  test("遊び方ガイド：招待 URL から入った初めての人には、部屋に入った後（ロビー）で1回だけ出る", async ({ page, newPlayer, guard }) => {
    await page.goto("/");
    await guideDialog(page).getByRole("button", { name: "遊び方ガイドを閉じる" }).click();
    await createRoom(page, "ホスト");
    const url = await inviteUrl(page, guard);
    const guest = await newPlayer();
    await guest.goto(url);
    await expect(guideDialog(guest)).toBeHidden();   // 名前を入れる前には出さない
    await guest.getByLabel(/あなたの名前/).fill("ゲスト");
    await guest.getByRole("button", { name: /部屋に入る/ }).click();
    await expect(guideDialog(guest)).toBeVisible();
    await guideDialog(guest).getByRole("button", { name: "遊び方ガイドを閉じる" }).click();
    await expect(guideDialog(guest)).toBeHidden();
  });
});

test("長所を選ぶ画面：手札10枚でも、決定のボタンと回戦の帯と短所がスクロールせずに見える。上限を超えるカードは押せない", async ({ page }) => {
  await soloToSelect(page);
  await expect(page.getByRole("button", { name: /^長所/ })).toHaveCount(10);
  await expect(submitButton(page)).toBeInViewport();
  await expect(roundLabel(page, 1)).toBeInViewport();
  await expect(page.getByText(/テーマ：/).first()).toBeInViewport();
  // テーマは回戦の帯と短所のカードの間の独立した1行（短所のカードの中には入れない。1台版と同じ）。折り返さない
  const themeRow = page.locator("#fixed-top").getByText(/^.+ テーマ：.+$/);
  await expect(themeRow).toHaveCount(1);
  expect(await themeRow.evaluate(oneLineOutsideFlaw)).toBe(true);
  // 第1回戦・手札10枚：あと2回戦あるので8枚まで
  await expect(page.getByText("あと2回戦あるので、今回は8枚まで", { exact: true })).toBeVisible();
  const cards = usableHandCards(page);
  const n = await cards.count();
  test.skip(n < 9, "矛盾NG の札が多く、上限まで選べない配り");
  for (let i = 0; i < 8; i++) await cards.nth(i).click();
  await expect(page.getByText(/選択中：8 \/ 最大8枚/)).toBeVisible();
  await expect(cards.nth(8)).toHaveAttribute("aria-disabled", "true");
  await cards.nth(8).click({ force: true });   // aria-disabled（押すと理由を出す）
  await expect(page.locator("#toast")).toHaveText("あと2回戦あるので、今回は8枚まで");
  await expect(page.getByText(/選択中：8 \/ 最大8枚/)).toBeVisible();
  await expect(submitButton(page)).toHaveText("この8枚で決定する");
});

test("投票：回答をタップして選び（もう一度押すと外れる）、下のボタンで投票する。4人分の回答でもボタンはスクロールせずに見える", async ({ page }) => {
  await soloToSelect(page);
  await usableHandCards(page).first().click();
  await submitButton(page).click();
  await expect(voteChoices(page)).toHaveCount(4);
  await expect(page.getByText(/^どれが一番「.+として」許せる？$/)).toBeVisible();
  const off = page.getByRole("button", { name: "投票する回答をタップして選んでください" });
  await expect(off).toBeDisabled();
  await expect(off).toBeInViewport();
  const second = voteChoices(page).nth(1);
  await second.click();
  await expect(second).toHaveAttribute("aria-checked", "true");
  await expect(voteButtons(page)).toHaveText(/^CPU [A-D] に投票する$/);
  await expect(voteButtons(page)).toBeInViewport();
  await second.click();
  await expect(second).toHaveAttribute("aria-checked", "false");
  await expect(off).toBeVisible();
  await castVote(page, 2);
  // 相手が CPU だけなので、投票すると全員がそろって、すぐ開票へ進む
  await expect(page.getByText("✅ 投票しました（ほかの人を待っています）").or(readyButton(page)).first()).toBeVisible();
});

test("回戦の帯：「第N回戦／全3回戦」が毎回の長所を選ぶ・投票・開票で正しく、最終結果まで進む", async ({ page }) => {
  await soloToSelect(page);
  let expected = 0;
  await playToFinal(page, {
    onScreen: async (kind, p, round) => {
      if (kind === "select") expected += 1;
      if (kind === "final") { await expect(p.getByText("最終結果", { exact: true })).toBeVisible(); return; }
      expect(round).toBe(expected);
      await expect(roundLabel(p, expected)).toBeVisible();
      if (kind === "tally") {
        await expect(readyButton(p)).toHaveText(expected < 3 ? `第${expected + 1}回戦へ進む（残り${3 - expected}回戦）` : "最終結果を見る");
      }
    }
  });
  expect(expected).toBe(3);
});

test("カットイン：自作カードの後にテーマ（約5秒）→回戦（約5秒）の順に出て、自動で消える。出ているあいだ締め切りの時計は進まない", async ({ page }) => {
  await soloToSelect(page, { waitCutin: false });
  await expect(page.getByText("今回のテーマ", { exact: true })).toBeVisible();
  await expect(cutin(page)).toHaveClass(/cutin--theme/);
  const t0 = Date.now();
  // 演出のあいだ、残り時間は設定の秒数（90秒）のまま止まっている
  await expect(page.locator("#fixed-top").getByText(/^残り 90秒$/)).toBeAttached();
  await expect(cutin(page)).toHaveClass(/cutin--round/, { timeout: 8000 });
  expect(Date.now() - t0, "テーマのカットインは約5秒").toBeGreaterThan(3500);
  await expect(page.locator("#fixed-top").getByText(/^残り 90秒$/)).toBeAttached();
  await expect(cutin(page)).toContainText("第1回戦");
  const t1 = Date.now();
  await expect(cutin(page)).toBeHidden({ timeout: 8000 });
  expect(Date.now() - t1, "回戦のカットインは約5秒").toBeGreaterThan(3500);
  // 演出が終わってから時計が進む
  await expect(page.locator("#fixed-top").getByText(/^残り (8\d|90)秒$/)).toBeAttached();
});

test("カットイン：タップで先へ進み・閉じる。開き直した人（入り直し）には出ない", async ({ page }) => {
  await soloToSelect(page, { waitCutin: false });
  await expect(cutin(page)).toHaveClass(/cutin--theme/);
  await cutinSkip(page).click();
  await expect(cutin(page)).toHaveClass(/cutin--round/);
  await cutinSkip(page).click();
  await expect(cutin(page)).toBeHidden();
  await page.reload();
  await expect(handHeading(page)).toBeVisible();
  await page.waitForTimeout(800);
  await expect(cutin(page)).toBeHidden();
});

test("初回だけのヒント：1回戦の長所を選ぶ画面で出て、2回戦では出ない。× で閉じられる", async ({ page }) => {
  await soloToSelect(page);
  await expect(selectHint(page)).toBeVisible();
  await page.getByRole("button", { name: "ヒントを閉じる" }).click();
  await expect(selectHint(page)).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("n1on.hint.select"))).toBe("1");
  let checked = false;
  await playToFinal(page, {
    onScreen: async (kind, p, round) => {
      if (kind === "select" && round === 2) { await expect(selectHint(p)).toBeHidden(); checked = true; }
    }
  });
  expect(checked).toBe(true);
});

test("N長2短：全員の提出の後、「伏せられた短所②をオープン…」の演出（裏向き→めくって表）が約5秒出てから投票になる。演出のあいだ時計は進まない", async ({ page }) => {
  await soloToSelect(page, { rule: true });
  await expect(page.getByText("◆ 短所 ②（裏向き） ◆")).toBeVisible();
  // N長2短（短所のカード2枚）でも、テーマはカードの外の1行
  expect(await page.locator("#fixed-top").getByText(/^.+ テーマ：.+$/).evaluate(oneLineOutsideFlaw)).toBe(true);
  await usableHandCards(page).first().click();
  await submitButton(page).click();
  // 画面の中央に大きく、裏向きのカード（ドラムロール）
  await expect(cutin(page)).toHaveClass(/cutin--reveal/);
  const t0 = Date.now();
  await expect(cutin(page)).toContainText("伏せられた短所②をオープン…");
  await expect(cutin(page).locator(".reveal-card")).not.toHaveClass(/open/);
  // 裏のあいだは、上の段の短所②も裏のまま。投票の残り時間は設定の秒数（45秒）のまま
  await expect(page.locator("#fixed-top").getByText("◆ 短所 ②（裏向き） ◆")).toBeAttached();
  await expect(page.locator("#fixed-top").getByText(/^残り 45秒$/)).toBeAttached();
  // 約2秒でめくれて表になる
  await expect(cutin(page).locator(".reveal-card")).toHaveClass(/open/, { timeout: 4000 });
  expect(Date.now() - t0).toBeGreaterThan(1200);
  await expect(cutin(page)).toContainText("短所 ②（オープン）");
  // 表を見せてから閉じる（全体で約5秒）
  await expect(cutin(page)).toBeHidden({ timeout: 6000 });
  expect(Date.now() - t0, "めくる演出は全体で約5秒").toBeGreaterThan(4000);
  await expect(page.locator("#fixed-top").getByText("短所 ②（オープン）")).toBeVisible();
  await expect(voteChoices(page)).toHaveCount(4);
});

test("N長2短：めくる演出はタップで先へ（裏のあいだはすぐめくり、表のあいだは閉じて投票へ）", async ({ page }) => {
  await soloToSelect(page, { rule: true });
  await usableHandCards(page).first().click();
  await submitButton(page).click();
  await expect(cutin(page)).toHaveClass(/cutin--reveal/);
  await page.waitForTimeout(500);   // 出た直後のタップは受け止めるだけ
  await cutinSkip(page).click();
  await expect(cutin(page).locator(".reveal-card")).toHaveClass(/open/);
  await page.waitForTimeout(500);
  await cutinSkip(page).click();
  await expect(cutin(page)).toBeHidden();
  await expect(page.locator("#fixed-top").getByText("短所 ②（オープン）")).toBeVisible();
});

test.describe("動きを減らす設定", () => {
  test.use({ reducedMotion: "reduce" });
  test("N長2短：めくる演出・カットインは動かさない（裏 → 表を切り替えるだけ）", async ({ page }) => {
    await soloToSelect(page, { rule: true, waitCutin: false });
    await expect(cutin(page)).toHaveClass(/still/);
    await dismissCutins(page);
    await usableHandCards(page).first().click();
    await submitButton(page).click();
    await expect(cutin(page)).toHaveClass(/cutin--reveal/);
    await expect(cutin(page)).toHaveClass(/still/);
    const running = await cutin(page).evaluate(el => el.getAnimations({ subtree: true }).filter(a => a.playState === "running" && a.effect && a.effect.getTiming().duration > 1).length);
    expect(running).toBe(0);
    // 裏 → 表に切り替わる（動きなし）
    await expect(cutin(page).locator(".reveal-card")).toHaveClass(/open/, { timeout: 4000 });
    await dismissCutins(page);
    await expect(page.locator("#fixed-top").getByText("短所 ②（オープン）")).toBeVisible();
  });
});

test("JOKER：選んだときは普通のカードと同じで、投票で全員の回答が並んだときにきらきらする", async ({ page }) => {
  await soloToSelect(page, { joker: true });
  await jokerCard(page).click();
  // 選んだ瞬間は金色の光（FX.sparkleJoker の flash）を出さない
  await expect(page.locator(".fx-flash.gold")).toHaveCount(0);
  await jokerInput(page).fill("E2E のジョーカー");
  await submitButton(page).click();
  const mine = page.locator(".vote-pick .chipg.joker", { hasText: "E2E のジョーカー" });
  await expect(mine).toHaveCount(1);
  await expect(mine).toHaveClass(/joker-reveal/);
  // きらきらは投票の段の始めだけ（そのあとの描き直しで外す）
  await expect(mine).not.toHaveClass(/joker-reveal/, { timeout: 5000 });
});

test("キーボード（スマホ）：自作カードの入力中にキーボードが開いても、下の固定のボタンが入力欄に重ならない", async ({ page, isMobile }) => {
  test.skip(!isMobile, "画面のキーボードはスマホだけ");
  await createRoom(page, "ホスト");
  await page.getByRole("button", { name: "＋ CPU を入れる" }).click();
  await startGame(page);
  const vp = page.viewportSize();
  const input = page.getByRole("textbox").nth(2);
  await input.click();
  await input.fill("キーボードの試験");
  // キーボードが開いた（見えている高さが減った）ときと同じにする
  await page.setViewportSize({ width: vp.width, height: Math.round(vp.height * 0.55) });
  await expect(page.locator("body")).toHaveClass(/kb-open/);
  await expect(input).toBeInViewport();
  const a = await input.boundingBox();
  const bar = await page.locator("#sticky-bar").boundingBox();
  const h = page.viewportSize().height;
  const barVisible = bar && bar.y < h && bar.y + bar.height > 0;
  if (barVisible) expect(a.y + a.height <= bar.y || a.y >= bar.y + bar.height, "入力欄と下のボタンが重ならない").toBe(true);
  await page.setViewportSize(vp);
});
