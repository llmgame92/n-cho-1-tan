// 1台で遊ぶ版（local/public）の画面を、利用者に見えるもの（ボタンの文字・見出し・ラベル・placeholder）でたどる補助関数。
// onclick 属性・内部の関数名・CSS のクラス・グローバル変数（state など）には頼らない。
import { expect } from "./test.js";

export const localTitle = page => page.getByRole("heading", { name: "N長1短ゲーム", exact: true });

// 遊び方ガイド（初めて開いた人には自動で1回出る）
export const guideDialog = page => page.getByRole("dialog", { name: "🔰 遊び方ガイド" });

// タイトルを開く。既定では「ガイドはもう見た」状態で開く（ガイドそのものを確かめる試験は guide: true）。
// 「見た」の記録は、ガイドを閉じたときに 1台版が localStorage の n1tan.guide.v1 に残すものと同じ
const skipGuideInstalled = new WeakSet();
export async function openLocalTitle(page, path = "/", { guide = false } = {}) {
  if (!guide && !skipGuideInstalled.has(page)) {
    skipGuideInstalled.add(page);
    await page.addInitScript(() => {
      try { if (!localStorage.getItem("n1tan.guide.v1")) localStorage.setItem("n1tan.guide.v1", "seen"); } catch (e) { /* noop */ }
    });
  }
  await page.goto(path);
  await expect(localTitle(page)).toBeVisible();
}

// テーマ・回戦のカットイン（「タップで閉じる」）。出ていれば、消えるまでタップする
export const cutin = page => page.getByText("タップで閉じる", { exact: true });
export async function closeCutin(page) {
  const c = cutin(page);
  await expect(async () => {
    if (await c.isVisible()) await c.click({ timeout: 2_000, force: true }).catch(() => {});
    await expect(c).toBeHidden({ timeout: 500 });
  }).toPass({ timeout: 10_000, intervals: [100, 200, 300] });
}

// 上の固定の段の「第N回戦／全3回戦」
export const roundNow = page => page.getByText(/^第\d回戦／全3回戦$/);
export async function currentRound(page) {
  return Number((/第(\d)回戦/.exec(await roundNow(page).textContent()) || [])[1] || 0);
}

// ボタンが、スクロールせずに見える場所（画面の中）にあるか
export async function expectInViewport(page, locator) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  const vp = page.viewportSize();
  expect(box, "ボタンの位置が取れない").not.toBeNull();
  expect(box.y, "ボタンが画面の上にはみ出している").toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, "ボタンが画面の下にはみ出している（スクロールしないと見えない）").toBeLessThanOrEqual(vp.height + 0.5);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 0.5);
}

// タイトルの「🃏 デッキ編集（短所N・長所M）」
export const deckButton = page => page.getByRole("button", { name: /^🃏 デッキ編集（短所\d+・長所\d+）$/ });
export async function deckCounts(page) {
  const m = /短所(\d+)・長所(\d+)/.exec(await deckButton(page).textContent());
  return { flaws: Number(m[1]), strengths: Number(m[2]) };
}
export const deckDialog = page => page.getByRole("dialog", { name: "◆ デッキ編集" });
export async function openDeck(page) {
  await deckButton(page).click();
  await expect(deckDialog(page)).toBeVisible();
  return deckDialog(page);
}
export const deckTab = (dialog, kind, n) => dialog.getByRole("button", { name: `${kind === "flaws" ? "短所" : "長所"}（${n}枚）` });
export async function addDeckCard(dialog, kind, text) {
  const placeholder = kind === "flaws" ? "例：LINEの返信が3日後" : "例：誕生日を絶対に忘れない";
  await dialog.getByPlaceholder(placeholder).fill(text);
  await dialog.getByRole("button", { name: "追加", exact: true }).click();
}
// デッキの1行（カードの文と「外す」「戻す」「削除」のボタン）
export const deckRow = (dialog, text) => dialog.getByRole("listitem").filter({ hasText: text });
// 行のボタン。見た目は「外す」「戻す」「削除」だけだが、読み上げでは「「<カードの文>」を外す」のように、どのカードかが付く
export const deckCardButton = (dialog, text, verb) => dialog.getByRole("button", { name: `「${text}」を${verb}`, exact: true });
export const deckAnyButton = (dialog, verb) => dialog.getByRole("button", { name: new RegExp(`^「.+」を${verb}$`) });
// まだデッキに入っている初期カードの最初の1行の文
export async function firstRemovableCard(dialog) {
  const name = await deckAnyButton(dialog, "外す").first().getAttribute("aria-label");
  return /^「(.+)」を外す$/.exec(name)[1];
}

// ---------------------------------------------------------------------------
// 手札を選んで出す（ソロ・対戦で共通）
// ---------------------------------------------------------------------------
// 1台版は、画面が切り替わった直後（約0.4秒）に画面の中のボタンを押しても何も起きない
// （連打で次の画面の同じ位置のボタンが押されないように、という仕様）。試験は人より速く押すので、
// 押したことが画面に出る（done() が true になる）まで押し直す。押せていれば押し直さない（選ぶ・外すの切り替えを戻さない）
export async function clickUntil(button, done) {
  await expect(async () => {
    if (!(await done())) await button.click({ timeout: 5_000 });
    expect(await done()).toBe(true);
  }).toPass({ timeout: 15_000, intervals: [100, 200, 300] });
}
// 手札の1枚を選ぶ（選ばれたら aria-pressed が true になる）
export async function selectHandCard(card) {
  await clickUntil(card, async () => (await card.getAttribute("aria-pressed")) === "true");
}
export const usableHandCards = page => page.getByRole("button", { name: /^長所/ }).filter({ hasNotText: "矛盾NG" });
export const jokerCard = page => page.getByRole("button", { name: /^👑 JOKER/ });
export const jokerInput = page => page.getByLabel("👑 JOKER：オリジナル長所を入力");

// ---------------------------------------------------------------------------
// 対戦モードを最後まで進める（1台を回す。人間の番は手札を選び、CPU は自動）
// ---------------------------------------------------------------------------
export async function playLocalMultiToFinal(page, { jokerRound = 1, onScreen, maxSteps = 200 } = {}) {
  const btn = name => page.getByRole("button", { name });
  const t = {
    final: page.getByText(/👑 総合優勝：/),
    cutin: cutin(page),
    cover: btn(/^.+ です。手札を見る$/),
    allSet: btn(/^(全員の回答を見る（このあと投票）|開票する)$/),
    submit: btn(/^この\d+枚で決定する$/),
    reveal: btn("🃏 2つ目の短所をめくる").first(),
    toVote: btn("全員で多数決投票へ進む"),
    voteCover: btn(/^.+ です。投票する$/),
    pick: page.getByRole("radio").first(),
    vote: btn(/に投票する$/),
    runoff: btn("決選投票を行う"),
    byCount: btn("原作ルール通り少ない枚数を勝者にする"),
    next: btn(/^(第\d回戦へ進む（残り\d回戦）|最終結果を見る)$/)
  };
  const any = Object.values(t).reduce((a, b) => a.or(b)).first();
  // 押すと画面が切り替わって、そのボタンが消える。切り替わった直後で押しても何も起きなかったときは押し直す
  const press = button => clickUntil(button, async () => !(await button.isVisible()));
  let jokers = 0;
  let usedRunoff = false;
  for (let step = 0; step < maxSteps; step++) {
    await expect(any).toBeVisible();
    if (await t.final.isVisible()) { if (onScreen) await onScreen("final", page); return { jokers }; }
    // カットインは画面全体を覆うので、先に閉じる（出ている間は後ろのボタンが押せない）
    if (await t.cutin.isVisible()) { if (onScreen) await onScreen("cutin", page); await closeCutin(page); continue; }
    if (await t.cover.isVisible()) { if (onScreen) await onScreen("cover", page); await press(t.cover); continue; }
    if (await t.submit.isVisible()) {
      if (onScreen) await onScreen("turn", page);
      const round = await currentRound(page);
      if (round === jokerRound && await jokerCard(page).count()) {
        jokers++;
        await selectHandCard(jokerCard(page));
        await jokerInput(page).fill(`E2E ジョーカー ${jokers}`);
      } else if (await usableHandCards(page).count()) {
        await selectHandCard(usableHandCards(page).first());
      }
      await press(t.submit);
      continue;
    }
    // めくった後も、札の表面の「めくる」ボタンは裏面に隠れて DOM に残るので、「投票へ進む」を先に見る
    if (await t.toVote.isVisible()) { if (onScreen) await onScreen("reveal", page); await press(t.toVote); continue; }
    if (await t.reveal.isVisible()) {
      // 押すと、めくる演出（0.75秒）の間はボタンが押せなくなり、そのあとに「投票へ進む」が出る
      await clickUntil(t.reveal, async () => (await t.toVote.isVisible()) || (await t.reveal.isDisabled()));
      await expect(t.toVote).toBeVisible();
      continue;
    }
    if (await t.voteCover.isVisible()) { if (onScreen) await onScreen("voteCover", page); await press(t.voteCover); continue; }
    if (await t.allSet.isVisible()) { if (onScreen) await onScreen("allSet", page); await press(t.allSet); continue; }
    // 投票：回答のカードをタップして選び、下の固定のボタンで投票する
    if (await t.pick.isVisible()) {
      if (onScreen) await onScreen("vote", page);
      await clickUntil(t.pick, async () => (await t.pick.getAttribute("aria-checked")) === "true");
      await press(t.vote);
      continue;
    }
    if (await t.runoff.isVisible()) {
      // 同票：1度は決選投票、それでも決まらなければ原作ルール（少ない枚数）で
      if (!usedRunoff) { usedRunoff = true; await press(t.runoff); } else { await press(t.byCount); }
      continue;
    }
    if (await t.next.isVisible()) { if (onScreen) await onScreen("tally", page); await press(t.next); continue; }
  }
  throw new Error("最終結果まで進みませんでした");
}
