// オンライン版：画面下の PR バナー。公式のホスト名（n-cho-1-tan-online.pages.dev）で開いたときだけ出る
// （site/public/js/config.js の IS_OFFICIAL）。
//
// 公式のホスト名での表示と × の挙動は、アプリのホスト名の判定には手を入れず、Playwright の通信の横取り（route）で
// 「公式のホスト名あての通信を、実際には送らずに手元のサーバーの応答で返す」ことで確かめる。
// 公開中のサイトへは1件も通信しない（見張りが外部への通信を止めて記録するので、漏れれば試験が失敗する）。
import { test, expect } from "../support/test.js";
import { OFFICIAL_ONLINE_HOST, ONLINE_URL } from "../support/urls.js";
import { createRoom, openTitle, titleHeading } from "../support/online.js";

test.use({ baseURL: ONLINE_URL });

const banner = page => page.getByRole("complementary", { name: "お知らせ（PR）" });
const communityNote = page => page.getByText(/これは有志が立てたサーバーです/);

async function serveOfficialHostLocally(context, guard, { bannerOn = false } = {}) {
  guard.allowHost(OFFICIAL_ONLINE_HOST);
  await context.route(`https://${OFFICIAL_ONLINE_HOST}/**`, async route => {
    const u = new URL(route.request().url());
    const response = await route.fetch({ url: ONLINE_URL + u.pathname + u.search });
    // いまは表示を止めている（config.js の BANNER_ENABLED = false）。仕組みが動くことは、試験の中だけ true にして確かめる
    if (bannerOn && u.pathname === "/js/config.js") {
      const body = (await response.text()).replace("export const BANNER_ENABLED = false;", "export const BANNER_ENABLED = true;");
      if (!body.includes("BANNER_ENABLED = true;")) throw new Error("config.js に BANNER_ENABLED = false; が見つかりません");
      await route.fulfill({ response, body });
      return;
    }
    await route.fulfill({ response });
  });
}

test("手元のサーバーでは PR バナーを出さず、有志のサーバーである旨を出す", async ({ page }) => {
  await openTitle(page);
  await expect(communityNote(page)).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  await createRoom(page, "バナー確認");
  await expect(banner(page)).toHaveCount(0);
});

test("公開中の設定（BANNER_ENABLED = false）では、公式のホスト名でも PR バナーを出さない", async ({ page, guard }) => {
  await serveOfficialHostLocally(page.context(), guard);
  await page.goto(`https://${OFFICIAL_ONLINE_HOST}/`);
  await expect(titleHeading(page)).toBeVisible();
  await expect(communityNote(page)).toHaveCount(0);
  await expect(banner(page)).toHaveCount(0);
});

test("表示を有効にすると、公式のホスト名では PR バナーが出て、× で閉じると読み込み直しても出ない（別の人には出る）", async ({ page, newPlayer, guard }) => {
  await serveOfficialHostLocally(page.context(), guard, { bannerOn: true });
  await page.goto(`https://${OFFICIAL_ONLINE_HOST}/`);
  await expect(titleHeading(page)).toBeVisible();
  await expect(communityNote(page)).toHaveCount(0);
  await expect(banner(page)).toBeVisible();
  await expect(banner(page)).toContainText("LLM実験ノート");

  await banner(page).getByRole("button", { name: "このお知らせを閉じる" }).click();
  await expect(banner(page)).toHaveCount(0);
  await page.reload();
  await expect(titleHeading(page)).toBeVisible();
  await expect(banner(page)).toHaveCount(0);

  // 閉じた記録はそのブラウザにだけ残る。別の人（別のコンテキスト）には出る
  const other = await newPlayer();
  await serveOfficialHostLocally(other.context(), guard, { bannerOn: true });
  await other.goto(`https://${OFFICIAL_ONLINE_HOST}/`);
  await expect(banner(other)).toBeVisible();
});
