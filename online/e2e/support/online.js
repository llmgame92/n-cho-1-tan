// オンライン版の画面を、利用者に見えるもの（ボタンの文字・見出し・入力欄のラベル/placeholder）でたどる補助関数。
// onclick 属性・内部の関数名・CSS のクラス・window.S には頼らない（画面の作りを直しても試験が壊れにくいように）。
import { expect } from "./test.js";

export const titleHeading = page => page.getByRole("heading", { name: "N長1短 online", exact: true });

export async function openTitle(page, path = "/") {
  await page.goto(path);
  await expect(titleHeading(page)).toBeVisible();
}

export async function enterName(page, name) {
  await page.getByLabel(/あなたの名前/).fill(name);
}

// ロビーに出る部屋コード（5文字）。読み上げ用に「部屋コード H 5 K P H」と1文字ずつ区切った文が隠れて付き、
// 見た目の5文字（読み上げからは隠す）は選んでコピーできるよう、そのまま並ぶ。ここでは見た目の5文字を取る
export function roomCodeLocator(page) {
  return page.getByRole("paragraph").filter({ hasText: /^部屋コード / }).getByText(/^[A-HJ-NP-Z2-9]{5}$/);
}

// url：タイトルの場所（既定は baseURL の "/"。1台版の試験から呼ぶときは絶対 URL を渡す）
export async function createRoom(page, name, { url = "/" } = {}) {
  await openTitle(page, url);
  await enterName(page, name);
  await page.getByRole("button", { name: "部屋を作る", exact: true }).click();
  const code = roomCodeLocator(page);
  await expect(code).toHaveText(/^[A-HJ-NP-Z2-9]{5}$/);
  await expect(page.getByRole("button", { name: "対戦をはじめる（3回戦）" })).toBeVisible();
  return (await code.textContent()).trim();
}

// 「招待 URL を送る」を押して、共有シートに渡された URL を返す
export async function inviteUrl(page, guard) {
  const shared = await guard.captureShare(page, () => page.getByRole("button", { name: /招待 URL を送る/ }).click());
  expect(shared.url).toMatch(/\?r=[A-HJ-NP-Z2-9]{5}$/);
  return shared.url;
}

// 招待 URL を開いて名前を入れて入る（ロビーまで）
export async function joinByInvite(page, url, name) {
  await page.goto(url);
  await expect(titleHeading(page)).toBeVisible();
  await expect(page.getByPlaceholder("部屋コード（5文字）")).toHaveValue(new URL(url).searchParams.get("r"));
  await enterName(page, name);
  await page.getByRole("button", { name: "部屋に入る", exact: true }).click();
  await expect(page.getByText("ホストが始めるのを待っています…")).toBeVisible();
}

export function participantsHeading(page) {
  return page.getByText(/^参加者（\d \/ 4）$/);
}

export async function startGame(host) {
  await host.getByRole("button", { name: "対戦をはじめる（3回戦）" }).click();
}

export const customHeading = page => page.getByRole("heading", { name: "自作カードを入れよう" });

// 自作カードの段。cards: [{ kind: "strength" | "flaw", text }]（3枚まで）。null なら「入れずに進む」
export async function submitCustomCards(page, cards) {
  await expect(customHeading(page)).toBeVisible();
  if (!cards) {
    await page.getByRole("button", { name: "入れずに進む", exact: true }).click();
  } else {
    // 入力欄は3行。行ごとの「長所」「短所」ボタンで種類を変え、入力欄は placeholder（例：…）で見分ける
    const inputs = page.getByRole("textbox");
    await expect(inputs).toHaveCount(3);
    const kindButtons = { strength: page.getByRole("button", { name: "長所", exact: true }), flaw: page.getByRole("button", { name: "短所", exact: true }) };
    for (let i = 0; i < cards.length; i++) {
      await kindButtons[cards[i].kind].nth(i).click();
      await inputs.nth(i).fill(cards[i].text);
    }
    await page.getByRole("button", { name: "これで決定", exact: true }).click();
  }
  // 最後の1人が出すと、すぐに長所を選ぶ段へ進む
  await expect(page.getByText("✅ 提出しました").or(handHeading(page))).toBeVisible();
}

// ---------------------------------------------------------------------------
// 対戦を最後まで進める
// ---------------------------------------------------------------------------
export const submitButton = page => page.getByRole("button", { name: /^この\d+枚で決定する$/ });
export const voteButtons = page => page.getByRole("button", { name: /に投票する$/ });
export const readyButton = page => page.getByRole("button", { name: /^(第\d回戦へ進む|最終結果を見る)$/ });
export const finalBanner = page => page.getByText(/👑 総合優勝：/);
// 手札（「長所」で始まるボタン。矛盾NG は選べない）と JOKER
export const usableHandCards = page => page.getByRole("button", { name: /^長所/ }).filter({ hasNotText: "矛盾NG" });
export const jokerCard = page => page.getByRole("button", { name: /^👑 JOKER/ });
export const handHeading = page => page.getByText("あなたの手札", { exact: true });
// JOKER の文の欄。見た目のラベルは「👑 JOKER：オリジナル長所を入力」だが、読み上げの名前は aria-label の方
export const jokerInput = page => page.getByRole("textbox", { name: "👑 JOKER：オリジナル長所を入力（30文字まで）" });

// 長所を選んで決定する。useJoker が文字列なら JOKER をその文で出す
export async function chooseAndSubmit(page, { useJoker } = {}) {
  await expect(handHeading(page)).toBeVisible();
  if (useJoker && await jokerCard(page).count()) {
    await jokerCard(page).click();
    await jokerInput(page).fill(useJoker);
  } else if (await usableHandCards(page).count()) {
    await usableHandCards(page).first().click();
  } else if (await jokerCard(page).count()) {
    await jokerCard(page).click();
    await jokerInput(page).fill("E2E 予備のジョーカー");
  }
  // 選べる札が1枚も無いときは0枚で出せる
  await submitButton(page).click();
  await expect(submitButton(page)).toHaveCount(0);
}

// 1人分の進行を最後（最終結果）まで。onScreen(kind, page) で各画面を受け取れる。
// jokerRounds: JOKER を出す回戦の番号 → 文
export async function playToFinal(page, { jokerRounds = {}, onScreen, maxSteps = 60 } = {}) {
  let round = 1;
  for (let step = 0; step < maxSteps; step++) {
    const any = submitButton(page).or(voteButtons(page)).or(readyButton(page)).or(finalBanner(page)).first();
    await expect(any).toBeVisible({ timeout: 60_000 });
    if (await finalBanner(page).isVisible()) {
      if (onScreen) await onScreen("final", page);
      return;
    }
    if (await submitButton(page).isVisible()) {
      const pill = await page.getByText(/^Round \d \/ 3$/).textContent().catch(() => "");
      const m = /Round (\d)/.exec(pill || "");
      if (m) round = Number(m[1]);
      if (onScreen) await onScreen("select", page, round);
      await chooseAndSubmit(page, { useJoker: jokerRounds[round] });
      continue;
    }
    if (await voteButtons(page).first().isVisible()) {
      if (onScreen) await onScreen("vote", page, round);
      await voteButtons(page).first().click();
      await expect(voteButtons(page)).toHaveCount(0);
      continue;
    }
    if (await readyButton(page).isVisible()) {
      if (onScreen) await onScreen("tally", page, round);
      await readyButton(page).click().catch(() => { /* 時間切れで先に進んだ */ });
      await expect(readyButton(page)).toHaveCount(0);
      continue;
    }
  }
  throw new Error("最終結果まで進みませんでした");
}
