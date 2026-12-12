// 1台で遊ぶ版：はじめての人が迷わないための仕組み
//   遊び方ガイド（初回だけ自動で1回）・タイトルの入口・3段の骨組み（ボタンは画面の中に固定）・回戦の帯・
//   テーマと回戦のカットイン・テーマの札・初回だけのヒント・キーボードが開いたとき
import { test, expect } from "../support/test.js";
import { LOCAL_URL } from "../support/urls.js";
import {
  clickUntil, closeCutin, cutin, currentRound, expectInViewport, guideDialog, jokerCard, jokerInput, localTitle, openLocalTitle,
  playLocalMultiToFinal, roundNow, selectHandCard, usableHandCards
} from "../support/local.js";

test.use({ baseURL: LOCAL_URL });

const hint = page => page.getByRole("note", { name: "はじめての人へのヒント" });
// テーマの行（回戦の帯と短所のカードの間の独立した1行。短所のカードの中には入れない。オンライン版と同じ）
const themeChip = page => page.locator("#game-top").getByText(/^.+ テーマ：.+$/).first();
// テーマの行：短所のカードの外にあり、1行に収まって（折り返さず）、はみ出していない（省略もしない）
const oneLineOutsideFlaw = el => {
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
  return !el.closest(".flaw-mini") && el.getBoundingClientRect().height < lh * 1.6 && el.scrollWidth <= el.clientWidth + 1;
};
// 出ているカットインの中身（「タップで先へ」の親）
const cutinBox = page => cutin(page).locator("..");

async function startSolo(page, { joker = false } = {}) {
  if (joker) await page.getByRole("button", { name: "ON", exact: true }).click();
  await page.getByRole("button", { name: "ソロモードをはじめる" }).click();
  await expect(page.getByText("手札10枚から相殺できる長所を選択")).toBeAttached();
}

test("遊び方ガイド：初めて開いた人にだけ自動で1回出て、閉じたら次からは出ない。上の帯とタイトルの入口から開ける", async ({ page }) => {
  await openLocalTitle(page, "/", { guide: true });
  const guide = guideDialog(page);
  await expect(guide).toBeVisible();
  await expect(guide.getByText("STEP 1 / 4")).toBeVisible();
  await expect(guide.getByRole("heading", { name: "テーマと短所が出る" })).toBeVisible();
  // 紙芝居を送る・戻す。最後のページは「はじめる」と「くわしいルール」
  await guide.getByRole("button", { name: "次へ" }).click();
  await expect(guide.getByText("STEP 2 / 4")).toBeVisible();
  await expect(guide.getByText(/少ない枚数ほど強い/)).toBeVisible();
  await expectInViewport(page, guide.getByRole("button", { name: "次へ" }));
  await guide.getByRole("button", { name: "戻る" }).click();
  await expect(guide.getByText("STEP 1 / 4")).toBeVisible();
  for (let i = 0; i < 3; i++) await guide.getByRole("button", { name: "次へ" }).click();
  await expect(guide.getByText("STEP 4 / 4")).toBeVisible();
  await expect(guide.getByRole("heading", { name: "ソロとデッキ編集" })).toBeVisible();
  await expect(guide.getByRole("button", { name: "📖 くわしいルール" })).toBeVisible();
  // 見出し「🔰 遊び方ガイド」と STEP は切れずに見え、下の「1：テーマと短所 2：…」の行はもう無い
  await expectInViewport(page, guide.getByRole("heading", { name: "🔰 遊び方ガイド" }));
  await expectInViewport(page, guide.getByText("STEP 4 / 4"));
  await expect(guide.getByText(/1：テーマと短所/)).toHaveCount(0);
  // Esc で閉じる
  await page.keyboard.press("Escape");
  await expect(guide).toBeHidden();

  // 読み込み直しても、もう自動では出ない
  await page.reload();
  await expect(localTitle(page)).toBeVisible();
  await page.waitForTimeout(800);
  await expect(guide).toBeHidden();

  // タイトルの入口（3つの流れの要約つき）から開き、枠の外を押して閉じる
  const steps = page.getByRole("region", { name: "はじめての人へ" }).getByRole("listitem");
  await expect(steps).toHaveText(["1テーマと短所が出る", "2許せる長所を選ぶ（少ないほど強い）", "3一番許せる人に投票"]);
  await page.getByRole("button", { name: /^はじめての人へ\s+30秒で分かる遊び方/ }).click();
  await expect(guide).toBeVisible();
  await expect(guide.getByText("STEP 1 / 4")).toBeVisible();
  await page.mouse.click(4, 4);
  await expect(guide).toBeHidden();

  // 上の帯の「🔰 遊び方」から開き、最後の「はじめる」で閉じる
  await page.getByRole("button", { name: "🔰 遊び方", exact: true }).click();
  await expect(guide).toBeVisible();
  for (let i = 0; i < 3; i++) await guide.getByRole("button", { name: "次へ" }).click();
  await guide.getByRole("button", { name: "はじめる" }).click();
  await expect(guide).toBeHidden();
});

test("ソロ：テーマのカットインが出て自動で消え、段・テーマの札・初回だけのヒントが出る。提出のボタンはスクロールせずに見える", async ({ page }) => {
  await openLocalTitle(page);
  await startSolo(page);

  // テーマのカットイン（ソロは1回きりなので回戦のカットインは無い）。約5秒出て、触らなくても消える
  await expect(cutin(page)).toBeVisible();
  const shownAt = Date.now();
  await expect(page.getByText("今回のテーマ", { exact: true })).toBeVisible();
  await expect(page.getByText("ソロ・1回きり", { exact: true })).toBeVisible();
  await expect(cutin(page)).toBeHidden({ timeout: 8_000 });
  expect(Date.now() - shownAt, "カットインは約5秒出る").toBeGreaterThan(3_500);

  // 回戦の帯の代わりに今の段。テーマは短所のカードの外の独立した1行
  await expect(page.getByText(/^長所を選ぶ／ソロ・1回きり$/)).toBeVisible();
  await expect(themeChip(page)).toBeVisible();
  expect(await themeChip(page).evaluate(oneLineOutsideFlaw)).toBe(true);
  await expect(page.getByRole("button", { name: /^長所/ })).toHaveCount(10);

  // 初回だけのヒント
  await expect(hint(page)).toBeVisible();
  await expect(hint(page)).toContainText("少ない枚数ほど強い");

  // 手札10枚：提出のボタンはスクロールせずに画面の中。最後の1枚までスクロールしても画面の中のまま
  const submit = page.getByRole("button", { name: /^この\d+枚で提出する$/ });
  await expectInViewport(page, submit);
  const viewport = page.viewportSize();
  if (viewport.width < 600) await expect(page.getByText(/^↓ 手札はあと\d+枚$/)).toBeVisible();
  await page.getByRole("button", { name: /^長所/ }).last().scrollIntoViewIfNeeded();
  await expectInViewport(page, page.getByRole("button", { name: /^長所/ }).last());
  await expectInViewport(page, submit);

  // × でヒントが消える
  await hint(page).getByRole("button", { name: "ヒントを閉じる" }).click();
  await expect(hint(page)).toHaveCount(0);

  // 1枚出して結果へ → 別のお題：ヒントはもう出ない
  await selectHandCard(usableHandCards(page).first());
  await clickUntil(submit, async () => (await page.getByText(/^出した長所（\d枚）$/).count()) > 0);
  await expect(page.getByText(/^結果をシェア／ソロ・1回きり$/)).toBeVisible();
  await expectInViewport(page, page.getByRole("button", { name: "別のお題で遊ぶ" }));
  await clickUntil(page.getByRole("button", { name: "別のお題で遊ぶ" }), async () => (await cutin(page).count()) > 0);
  await closeCutin(page);
  await expect(page.getByText("手札10枚から相殺できる長所を選択")).toBeVisible();
  await expect(hint(page)).toHaveCount(0);

  // 読み込み直しても出ない（このブラウザに「見た」が残る）
  await page.reload();
  await expect(localTitle(page)).toBeVisible();
  await startSolo(page);
  await closeCutin(page);
  await expect(page.getByText("手札10枚から相殺できる長所を選択")).toBeVisible();
  await expect(hint(page)).toHaveCount(0);
});

test("対戦：テーマ→第1回戦のカットインが続けて出て、タップで閉じる。回戦の帯・投票の問い・下のボタンが各回で正しい", async ({ page }) => {
  await openLocalTitle(page);
  await page.getByRole("button", { name: "対戦モード（2〜4人）" }).click();
  await page.getByRole("button", { name: "4人", exact: true }).click();
  await page.getByRole("button", { name: "対戦をはじめる（全3回戦）" }).click();

  // テーマのカットイン（約5秒）→ 続けて第1回戦のカットイン。第1回戦の方をタップで閉じる
  await expect(cutinBox(page)).toContainText("今回のテーマ");
  await expect(cutinBox(page)).toContainText("全3回戦");
  await expect(cutinBox(page)).toContainText("全3回戦　● ○ ○", { timeout: 8_000 });
  await expect(cutinBox(page)).toContainText("第1回戦");
  await expect(cutinBox(page)).not.toContainText("今回のテーマ");
  await closeCutin(page);
  await expect(roundNow(page)).toHaveText("第1回戦／全3回戦");
  const theme = /テーマ：(.+)$/.exec((await themeChip(page).textContent()).trim())[1];

  const roundsSeen = new Set();
  const cutinRounds = [];
  let voteScreens = 0;
  let voteHints = 0;
  await playLocalMultiToFinal(page, {
    jokerRound: 0,
    onScreen: async (kind, p) => {
      if (kind === "cutin") {
        const m = /全3回戦　([●○] [●○] [●○])/.exec(await cutinBox(p).innerText());
        if (m) cutinRounds.push(m[1]);
        return;
      }
      if (kind === "turn") {
        const r = await currentRound(p);
        roundsSeen.add(r);
        await expect(p.getByText(/^長所を選ぶ：.+ の番$/)).toBeVisible();
        await expect(themeChip(p)).toHaveText(new RegExp("テーマ：" + theme + "$"));
        await expectInViewport(p, p.getByRole("button", { name: /^この\d+枚で決定する$/ }));
      }
      if (kind === "vote") {
        voteScreens++;
        if (await hint(p).count()) voteHints++;
        // 問いにテーマが入る。4人の回答の一番下を選んでも、投票のボタンは画面の中
        await expect(p.getByRole("heading", { name: /^どれが一番「.+」許せる？$/ })).toContainText("「" + theme + "として」");
        const picks = p.getByRole("radio");
        // 決選投票は同票の人だけ。パス（出せるカードなし）の人は候補に入らない
        const runoff = (await p.getByText(/^決選投票：/).count()) > 0;
        if (runoff) expect(await picks.count()).toBeGreaterThanOrEqual(2);
        else await expect(picks).toHaveCount(4 - (await p.getByRole("radiogroup", { name: "回答" }).getByText("投票の候補から外れます").count()));
        await expect(p.getByRole("button", { name: "投票する回答をタップして選んでください" })).toBeDisabled();
        await clickUntil(picks.last(), async () => (await picks.last().getAttribute("aria-checked")) === "true");
        await expectInViewport(p, p.getByRole("button", { name: /に投票する$/ }));
      }
      if (kind === "tally") {
        const r = await currentRound(p);
        const next = p.getByRole("button", { name: r < 3 ? `第${r + 1}回戦へ進む（残り${3 - r}回戦）` : "最終結果を見る", exact: true });
        await expectInViewport(p, next);
      }
    }
  });
  expect([...roundsSeen].sort()).toEqual([1, 2, 3]);
  // 第2回戦・第3回戦の始めにも回戦のカットインが出た
  expect(cutinRounds).toEqual(["● ● ○", "● ● ●"]);
  // 投票のヒントは最初の1回だけ
  expect(voteScreens).toBeGreaterThanOrEqual(3);
  expect(voteHints).toBe(1);
  await expect(page.getByText(/^最終結果／全3回戦$/)).toBeVisible();
  await expectInViewport(page, page.getByRole("button", { name: "もう一度遊ぶ" }));
});

test("動きを減らす設定：カットインは動かさずに約1秒だけ出て、文は読み上げにも流れる", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openLocalTitle(page);
  await startSolo(page);
  await expect(cutin(page)).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /^今回のテーマは「.+」。/ })).toBeAttached();
  await expect(cutin(page)).toBeHidden({ timeout: 2_000 });
});

test("キーボードが開いたとき（見える高さが縮んだとき）、下のボタンが入力欄に重ならない", async ({ page }) => {
  await openLocalTitle(page);
  await startSolo(page, { joker: true });
  await closeCutin(page);
  await selectHandCard(jokerCard(page));
  const input = jokerInput(page);
  const submit = page.getByRole("button", { name: /^この\d+枚で提出する$/ });
  await input.click();
  await expect(input).toBeFocused();

  // キーボードの代わりに、見える高さを7割に縮める
  const vp = page.viewportSize();
  await page.setViewportSize({ width: vp.width, height: Math.round(vp.height * 0.7) });
  await expect(input).toBeFocused();
  await input.scrollIntoViewIfNeeded();
  await expect.poll(async () => {
    const a = await input.boundingBox();
    const b = await submit.boundingBox();
    const h = page.viewportSize().height;
    // 入力欄が画面の中に見えていて、ボタンと重なっていない
    const visible = a.y >= 0 && a.y + a.height <= h;
    const overlap = !(b.y >= a.y + a.height || b.y + b.height <= a.y);
    return visible && !overlap;
  }).toBe(true);
  // ボタンは画面の下に貼り付いていない（本文の続きにある）：入力欄を見ている間、画面の下端にかぶさらない
  await page.evaluate(() => window.scrollTo(0, 0));
  const box = await submit.boundingBox();
  expect(box.y).toBeGreaterThan(page.viewportSize().height - 1);
  await input.fill("キーボードの試験");

  // キーボードを閉じる（高さを戻してフォーカスを外す）と、ボタンはまた画面の中に固定される
  await page.setViewportSize(vp);
  await page.getByRole("heading", { name: "あなたの手札" }).click();
  await expectInViewport(page, submit);
});

test("対戦（人間2人）：端末を渡す画面で誰に渡すかが分かり、出し終えた・投票し終えたら知らせる。1回に出せる枚数の上限が出る", async ({ page }) => {
  await openLocalTitle(page);
  await page.getByRole("button", { name: "対戦モード（2〜4人）" }).click();
  await page.getByRole("button", { name: "2人", exact: true }).click();
  await page.getByRole("button", { name: "P2 はCPU（押すと人間に切り替え）", exact: true }).click();
  const names = page.getByRole("textbox");
  await names.nth(0).fill("甲");
  await names.nth(1).fill("乙");
  await page.getByRole("button", { name: "対戦をはじめる（全3回戦）" }).click();
  await closeCutin(page);

  const btn = name => page.getByRole("button", { name, exact: true });
  const heading = name => page.getByRole("heading", { name, exact: true });
  const press = b => clickUntil(b, async () => !(await b.isVisible()));

  // 1人目に渡す
  await expect(heading("端末を 甲 さん に渡してください")).toBeVisible();
  await expect(page.getByText("甲 さん 以外は画面を見ないでね")).toBeVisible();
  await expectInViewport(page, btn("甲 です。手札を見る"));
  await press(btn("甲 です。手札を見る"));

  // 上限：第1回戦・手札10枚なら8枚まで。上限に達したら、残りのカードは押せない見た目になり、押すとトースト
  await expect(page.getByText("あと2回戦あるので、今回は8枚まで", { exact: true })).toBeVisible();
  await expect(page.getByText(/^選択中：0 \/ 最大8枚/)).toBeVisible();
  const usable = usableHandCards(page);
  const k = Math.min(8, await usable.count());
  for (let i = 0; i < k; i++) await selectHandCard(usable.nth(i));
  await expect(page.getByText(new RegExp("^選択中：" + k + " / 最大8枚"))).toBeVisible();
  if (k === 8 && (await usable.count()) > 8) {
    const extra = usable.nth(8);
    await expect(extra).toHaveAttribute("aria-disabled", "true");
    await extra.click({ force: true });   // aria-disabled でも押せる（押すとトースト）
    await expect(page.locator(".toast.show", { hasText: "あと2回戦あるので、今回は8枚まで" })).toBeVisible();
    await expect(extra).toHaveAttribute("aria-pressed", "false");
  }
  // 1枚だけ残して出す（後の回で使う分を残す）
  for (let i = k - 1; i >= 1; i--) await clickUntil(usable.nth(i), async () => (await usable.nth(i).getAttribute("aria-pressed")) === "false");
  await press(btn("この1枚で決定する"));

  // 2人目へ：「決定しました。端末を次の 乙 さんに渡してください」
  await expect(page.getByText("✅ 決定しました")).toBeVisible();
  await expect(heading("端末を次の 乙 さん に渡してください")).toBeVisible();
  await press(btn("乙 です。手札を見る"));
  await selectHandCard(usableHandCards(page).first());
  await press(btn("この1枚で決定する"));

  // 全員出した：端末をみんなが見える所に置く → 全員の回答 → 投票へ
  await expect(heading("全員出しました")).toBeVisible();
  await expect(page.getByText("端末をみんなが見える所に置いてください")).toBeVisible();
  await press(btn("全員の回答を見る（このあと投票）"));
  await press(btn("全員で多数決投票へ進む"));

  // 投票も1台を順に回す
  await expect(heading("端末を 甲 さん に渡してください")).toBeVisible();
  await press(btn("甲 です。投票する"));
  const pick = page.getByRole("radio").first();
  await clickUntil(pick, async () => (await pick.getAttribute("aria-checked")) === "true");
  await press(page.getByRole("button", { name: /に投票する$/ }));
  await expect(page.getByText("✅ 投票しました")).toBeVisible();
  await expect(heading("端末を次の 乙 さん に渡してください")).toBeVisible();
  await press(btn("乙 です。投票する"));
  await clickUntil(pick, async () => (await pick.getAttribute("aria-checked")) === "true");
  await press(page.getByRole("button", { name: /に投票する$/ }));
  await expect(heading("全員投票しました")).toBeVisible();
  await press(btn("開票する"));
  await expect(page.getByText(/^開票$/)).toBeVisible();

  // 残りの回：上限の文は各回で正しい（最終回戦は手札すべて）
  const limits = [];
  await playLocalMultiToFinal(page, {
    jokerRound: 0,
    onScreen: async (kind, p) => {
      if (kind !== "turn") return;
      limits.push([await currentRound(p), await p.locator("#app").getByText(/^(あと\d回戦あるので|最終回戦なので)/).innerText()]);
    }
  });
  const byRound = Object.fromEntries(limits.map(([r, t]) => [r, t]));
  expect(byRound[2]).toMatch(/^あと1回戦あるので、今回は\d+枚まで$/);
  expect(byRound[3]).toMatch(/^最終回戦なので、今回は手札すべて（\d+枚）まで$/);
});

// パス（出せるカードなし）の人は投票の候補から外す。候補が1人ならその人の勝ち、0人なら引き分けで、投票は飛ばす。
// 手札がすべて矛盾する配り方は、決まったデッキでは作れないので、全員の回答の画面で出したカードを直に0枚にして確かめる
test("対戦：パスした人は投票で「パス」と出て、候補（選べる回答）には入らない。パスした人も投票はできる", async ({ page }) => {
  await openLocalTitle(page);
  await page.getByRole("button", { name: "対戦モード（2〜4人）" }).click();
  await page.getByRole("button", { name: "対戦をはじめる（全3回戦）" }).click();
  await closeCutin(page);
  const show = page.getByRole("button", { name: /^.+ です。手札を見る$/ });
  await clickUntil(show, async () => !(await show.isVisible()));
  await selectHandCard(usableHandCards(page).first());
  const submit = page.getByRole("button", { name: "この1枚で決定する", exact: true });
  await clickUntil(submit, async () => !(await submit.isVisible()));
  const toVote = page.getByRole("button", { name: "全員で多数決投票へ進む", exact: true });
  await expect(toVote).toBeVisible();
  // あなた（P1）と CPU 1人をパスにする：候補は残りの2人
  await page.evaluate(async () => {
    const { state } = await import("./js/state.js");
    const { render } = await import("./js/render.js");
    state.players[0].selected = [];
    state.players[2].selected = [];
    render();
  });
  await clickUntil(toVote, async () => !(await toVote.isVisible()));
  const voteBtn = page.getByRole("button", { name: /^.+ です。投票する$/ });
  await clickUntil(voteBtn, async () => !(await voteBtn.isVisible()));
  const picks = page.getByRole("radio");
  await expect(picks).toHaveCount(2);
  // パスした人は同じ一覧に、選べない形で「パス」と出る（オンライン版と同じ）
  const answers = page.getByRole("radiogroup", { name: "回答" });
  await expect(answers.getByText("パス（出せるカードなし）")).toHaveCount(2);
  await expect(answers.getByText("投票の候補から外れます")).toHaveCount(2);
  // パスした「あなた」も投票できる
  await clickUntil(picks.first(), async () => (await picks.first().getAttribute("aria-checked")) === "true");
  const cast = page.getByRole("button", { name: /に投票する$/ });
  await clickUntil(cast, async () => !(await cast.isVisible()));
  await expect(page.getByText(/^開票$/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /^◆ 開票結果（全4票）$/ })).toBeVisible();
});

for (const [label, passIdx, expected] of [
  ["候補が1人：その人の勝ち", [1, 2, 3], /^👑 .+ の勝利！（ほかの人はパスのため投票なし・\+1pt）$/],
  ["候補が0人：この回は引き分け", [0, 1, 2, 3], /^全員パス（出せるカードなし）のため、この回は引き分け（0pt）$/]
]) {
  test("対戦：パスした人は投票の候補から外れる（" + label + "）", async ({ page }) => {
    await openLocalTitle(page);
    await page.getByRole("button", { name: "対戦モード（2〜4人）" }).click();
    await page.getByRole("button", { name: "対戦をはじめる（全3回戦）" }).click();
    await closeCutin(page);
    const show = page.getByRole("button", { name: /^.+ です。手札を見る$/ });
    await clickUntil(show, async () => !(await show.isVisible()));
    await selectHandCard(usableHandCards(page).first());
    const submit = page.getByRole("button", { name: "この1枚で決定する", exact: true });
    await clickUntil(submit, async () => !(await submit.isVisible()));
    const toVote = page.getByRole("button", { name: "全員で多数決投票へ進む", exact: true });
    await expect(toVote).toBeVisible();

    await page.evaluate(async idx => {
      const { state } = await import("./js/state.js");
      const { render } = await import("./js/render.js");
      idx.forEach(i => { state.players[i].selected = []; });
      render();
    }, passIdx);
    await expect(page.locator("#app").getByText("パス（出せるカードなし）").first()).toBeVisible();
    const next = page.getByRole("button", { name: "結果へ進む（パスが多いため投票なし）", exact: true });
    await clickUntil(next, async () => !(await next.isVisible()));
    // 投票の画面は出さずに結果へ
    await expect(page.getByRole("radiogroup")).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: expected })).toHaveText(expected);
    await expect(page.getByRole("heading", { name: "◆ この回は投票なし" })).toBeVisible();
  });
}

// N長2短：全員の提出の後（全員の回答を開いたとき）、オンライン版と同じ「伏せられた短所②をオープン…」の演出を出してから投票へ
async function startBlackjackMulti(page) {
  await openLocalTitle(page);
  await page.getByRole("button", { name: "対戦モード（2〜4人）" }).click();
  await page.getByRole("button", { name: "N長2短（ブラックジャック）" }).click();
  await page.getByRole("button", { name: "対戦をはじめる（全3回戦）" }).click();
  await closeCutin(page);
  const show = page.getByRole("button", { name: /^.+ です。手札を見る$/ });
  if (await show.isVisible()) await clickUntil(show, async () => !(await show.isVisible()));
  await expect(page.getByText("◆ 短所 ②（裏向き） ◆")).toBeVisible();
  // 短所のカードが2枚でも、テーマはカードの外の1行
  expect(await themeChip(page).evaluate(oneLineOutsideFlaw)).toBe(true);
  await selectHandCard(usableHandCards(page).first());
  const submit = page.getByRole("button", { name: "この1枚で決定する", exact: true });
  await clickUntil(submit, async () => !(await submit.isVisible()));
}

test("対戦（N長2短）：全員の提出の後、裏向きのカード→めくって表の演出が約5秒出て、そのあと投票へ進める", async ({ page }) => {
  await startBlackjackMulti(page);
  await expect(cutinBox(page)).toContainText("伏せられた短所②をオープン…");
  const t0 = Date.now();
  const card = page.locator("#cutin .reveal-card");
  await expect(card).not.toHaveClass(/open/);
  // 裏のあいだは、上の段の短所②も裏のまま・投票へ進むボタンはまだ無い
  await expect(page.locator("#game-top").getByText("◆ 短所 ②（裏向き） ◆")).toBeAttached();
  await expect(page.getByRole("button", { name: "全員で多数決投票へ進む" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "🃏 2つ目の短所をめくる" })).toHaveCount(0);
  await expect(card).toHaveClass(/open/, { timeout: 4_000 });
  expect(Date.now() - t0).toBeGreaterThan(1_200);
  await expect(cutinBox(page)).toContainText("短所 ②（オープン）");
  await expect(cutin(page)).toBeHidden({ timeout: 6_000 });
  expect(Date.now() - t0, "めくる演出は全体で約5秒").toBeGreaterThan(4_000);
  await expect(page.locator("#game-top").getByText("短所 ②（オープン）")).toBeVisible();
  await expectInViewport(page, page.getByRole("button", { name: "全員で多数決投票へ進む", exact: true }));
});

test("対戦（N長2短）：めくる演出はタップで先へ（裏のあいだはすぐめくり、表のあいだは閉じる）", async ({ page }) => {
  await startBlackjackMulti(page);
  await expect(cutinBox(page)).toContainText("伏せられた短所②をオープン…");
  const card = page.locator("#cutin .reveal-card");
  await page.waitForTimeout(500);   // 出た直後のタップは受け止めるだけ
  await cutin(page).click();
  await expect(card).toHaveClass(/open/);
  await page.waitForTimeout(500);
  await cutin(page).click();
  await expect(cutin(page)).toBeHidden();
  await expect(page.locator("#game-top").getByText("短所 ②（オープン）")).toBeVisible();
});

test("動きを減らす設定（N長2短）：めくる演出は動かさず、裏 → 表を切り替えるだけ", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await startBlackjackMulti(page);
  await expect(cutinBox(page)).toContainText("伏せられた短所②をオープン…");
  const running = await page.locator("#cutin").evaluate(el => el.getAnimations({ subtree: true }).filter(a => a.playState === "running" && a.effect && a.effect.getTiming().duration > 1).length);
  expect(running).toBe(0);
  await expect(page.locator("#cutin .reveal-card")).toHaveClass(/open/, { timeout: 4_000 });
  await closeCutin(page);
  await expect(page.locator("#game-top").getByText("短所 ②（オープン）")).toBeVisible();
});
