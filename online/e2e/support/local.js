// 1台で遊ぶ版（local/public）の画面を、利用者に見えるもの（ボタンの文字・見出し・ラベル・placeholder）でたどる補助関数。
// onclick 属性・内部の関数名・CSS のクラス・グローバル変数（state など）には頼らない。
import { expect } from "./test.js";

export const localTitle = page => page.getByRole("heading", { name: "N長1短ゲーム", exact: true });

export async function openLocalTitle(page, path = "/") {
  await page.goto(path);
  await expect(localTitle(page)).toBeVisible();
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
// まだデッキに入っている初期カードの最初の1行の文
export async function firstRemovableCard(dialog) {
  const row = dialog.getByRole("listitem").filter({ has: dialog.page().getByRole("button", { name: "外す", exact: true }) }).first();
  return (await row.innerText()).replace(/外す\s*$/, "").trim();
}

// ---------------------------------------------------------------------------
// 手札を選んで出す（ソロ・対戦で共通）
// ---------------------------------------------------------------------------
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
    cover: btn("タップして手札を表示"),
    submit: btn(/^この\d+枚で決定する$/),
    reveal: btn("🃏 2つ目の短所をめくる").first(),
    toVote: btn("全員で多数決投票へ進む"),
    voteCover: btn("タップして投票画面を開く"),
    vote: btn(/に投票する$/).first(),
    runoff: btn("決選投票を行う"),
    byCount: btn("原作ルール通り少ない枚数を勝者にする"),
    next: btn(/^(第\d回戦へ進む|最終結果を見る)$/)
  };
  const any = Object.values(t).reduce((a, b) => a.or(b)).first();
  let jokers = 0;
  let usedRunoff = false;
  for (let step = 0; step < maxSteps; step++) {
    await expect(any).toBeVisible();
    if (await t.final.isVisible()) { if (onScreen) await onScreen("final", page); return { jokers }; }
    if (await t.cover.isVisible()) { await t.cover.click(); continue; }
    if (await t.submit.isVisible()) {
      const round = Number((/Round (\d)/.exec(await page.getByText(/^Round \d \/ 3$/).textContent()) || [])[1] || 0);
      if (round === jokerRound && await jokerCard(page).count()) {
        jokers++;
        await jokerCard(page).click();
        await jokerInput(page).fill(`E2E ジョーカー ${jokers}`);
      } else if (await usableHandCards(page).count()) {
        await usableHandCards(page).first().click();
      }
      await t.submit.click();
      continue;
    }
    // めくった後も、札の表面の「めくる」ボタンは裏面に隠れて DOM に残るので、「投票へ進む」を先に見る
    if (await t.toVote.isVisible()) { if (onScreen) await onScreen("reveal", page); await t.toVote.click(); continue; }
    if (await t.reveal.isVisible()) {
      if (await t.reveal.isEnabled()) await t.reveal.click();
      await expect(t.toVote).toBeVisible(); // めくる演出のあとに出る
      continue;
    }
    if (await t.voteCover.isVisible()) { await t.voteCover.click(); continue; }
    if (await t.vote.isVisible()) { await t.vote.click(); continue; }
    if (await t.runoff.isVisible()) {
      // 同票：1度は決選投票、それでも決まらなければ原作ルール（少ない枚数）で
      if (!usedRunoff) { usedRunoff = true; await t.runoff.click(); } else { await t.byCount.click(); }
      continue;
    }
    if (await t.next.isVisible()) { if (onScreen) await onScreen("tally", page); await t.next.click(); continue; }
  }
  throw new Error("最終結果まで進みませんでした");
}
