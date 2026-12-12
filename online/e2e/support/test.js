// 試験の共通の土台。各試験は "@playwright/test" の代わりにこのファイルから test と expect を読む。
//
// guard（すべての試験に自動でかかる見張り）
//   ・はみ出し：開いているページで 250ms ごとに scrollWidth（html と body の大きい方）を測り、clientWidth
//     （= innerWidth からスクロールバーを除いた幅）を 1 秒続けて超えた画面を記録する。
//     揺れ・めくりなどの一瞬の演出は数えない。試験の最後にも、開いているページを測り直す。
//   ・コンソールエラーと、捕まえられなかった例外（pageerror）。試験の本体の間だけ（後片付けの中の分は stopWatchingConsole を参照）
//   ・HTTP の 4xx/5xx 応答（試験が guard.allowHttpError() で「意図したもの」と宣言したものを除く）
//   ・外部ホストへの通信（HTTP・WebSocket）。通信は実際には送らずに止め（abort）、記録して試験を失敗にする
//   試験の終わりに1つでもあれば、まとめて失敗として報告する。
//
// newPlayer()：2人目以降のプレイヤー用に、同じ画面幅・ブラウザの設定で別のコンテキスト（別の人）を作る。
//
// firstVisit（オンライン版の遊び方ガイド）：初めて開いた人にはガイドが自動で1回出て画面をふさぐので、既定では
// ページを開く前に「見た」（localStorage の n1on.guide.seen）にしておく。ガイドの試験だけ test.use({ firstVisit: true }) で外す。
//
// 共有シート（navigator.share）は OS の画面で試験から扱えないため、どのブラウザでも「渡された内容を記録して
// 成功を返す」ものに置き換える（アプリの「招待 URL を送る」「このデッキを共有」で渡す URL を受け取るため）。
// 受け取った内容は guard.captureShare(page, 操作) で読む。
import { test as base, expect } from "@playwright/test";
import { LOCAL_HOSTS } from "./urls.js";

export { expect };

// ページの中で動かす、はみ出しの見張り（addInitScript でページごとに入れる）
function overflowWatcher() {
  if (window.top !== window || window.__e2eOverflowInstalled) return;
  window.__e2eOverflowInstalled = true;
  const SAMPLE_MS = 250, STREAK = 4; // 4回続けて（約1秒）はみ出していたら記録する
  const reported = new Set();
  let streak = 0;

  // この画面は html と body の両方に overflow-x: hidden があり、はみ出した分は body の中で切り取られる
  // （横にスクロールはしないが、文字やボタンが切れて見えなくなる）。documentElement だけを測ると
  // 常に画面幅と同じになって見逃すので、切り取られた分を含む body の scrollWidth も測る。
  const measure = () => {
    const de = document.documentElement;
    if (!de || !document.body) return null;
    const scrollWidth = Math.max(de.scrollWidth, document.body.scrollWidth);
    return { scrollWidth, clientWidth: de.clientWidth, innerWidth: window.innerWidth, over: scrollWidth > de.clientWidth };
  };
  const screenName = () => {
    const open = document.querySelector("[role=dialog]:not([hidden])");
    const scope = open && open.offsetParent !== null ? open : document;
    const h = Array.from(scope.querySelectorAll("h1, h2, h3")).find(x => x.offsetParent !== null);
    return location.pathname + " / " + (h ? h.textContent.trim().replace(/\s+/g, " ").slice(0, 40) : "(見出しなし)");
  };
  const offenders = limit => {
    const els = Array.from(document.body.querySelectorAll("*")).filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.right > limit + 1 && getComputedStyle(el).position !== "fixed";
    });
    return els.filter(el => !els.some(o => o !== el && el.contains(o))).slice(0, 5).map(el =>
      el.tagName.toLowerCase() + ' "' + (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 30) + '" right=' + Math.round(el.getBoundingClientRect().right)
    );
  };
  const describe = m => ({ ...m, screen: screenName(), offenders: offenders(m.clientWidth) });
  const send = info => { try { window.__e2eReportOverflow(info); } catch (e) { /* 閉じかけのページ */ } };

  setInterval(() => {
    const m = measure();
    if (!m || !m.over) { streak = 0; return; }
    if (++streak < STREAK) return;
    const info = describe(m);
    if (reported.has(info.screen)) return;
    reported.add(info.screen);
    send(info);
  }, SAMPLE_MS);

  // 試験の最後に呼ぶ：今の画面がはみ出したままか（約1秒見る）
  window.__e2eOverflowSettled = async () => {
    for (let i = 0; i < STREAK; i++) {
      const m = measure();
      if (!m || !m.over) return null;
      await new Promise(r => setTimeout(r, SAMPLE_MS));
    }
    const m = measure();
    return m && m.over ? describe(m) : null;
  };
}

// 共有シートの代わり
function shareStub() {
  const share = data => {
    try { window.__e2eShare({ title: data && data.title, text: data && data.text, url: data && data.url }); } catch (e) { /* noop */ }
    return Promise.resolve();
  };
  try {
    Object.defineProperty(Navigator.prototype, "share", { value: share, configurable: true, writable: true });
    Object.defineProperty(Navigator.prototype, "canShare", { value: () => true, configurable: true, writable: true });
  } catch (e) { /* noop */ }
}

// オンライン版の遊び方ガイドを「見た」にしておく（すでに値があれば触らない）
function markGuideSeen() {
  try { if (localStorage.getItem("n1on.guide.seen") == null) localStorage.setItem("n1on.guide.seen", "1"); } catch (e) { /* 保存できないページ */ }
}

const isHttp = u => /^(https?|wss?):$/.test(u.protocol);

class Guard {
  constructor(testInfo) {
    this.testInfo = testInfo;
    this.allowedHosts = new Set(LOCAL_HOSTS);
    this.allowedConsole = [];
    this.allowedHttp = [{ url: /\/favicon\.ico$/, status: 404 }]; // ブラウザが自分で取りに行くもの
    this.external = [];
    this.consoleErrors = [];
    this.pageErrors = [];
    this.httpErrors = [];
    this.overflows = [];
    this.shares = [];
    this.contexts = [];
    this.watching = true;
  }

  // 試験の本体が終わったら、コンソールの見張りをやめる。後片付けの中で Playwright が撮るスクリーンショット
  // （screenshot: "only-on-failure" は、成否が決まる前に、閉じる前のページを毎回いったん撮る）は、
  // WebKit ではページに <style> を差し込むので、この画面の CSP（style-src 'self'）に止められてコンソールエラーが出る。
  // それはアプリのものではないので数えない。
  stopWatchingConsole() { this.watching = false; }

  // 意図したコンソールエラー（理由をコメントで書いてから使う）
  allowConsoleError(re) { this.allowedConsole.push(re); }
  // 意図した 4xx/5xx（status を省くと、その URL のどの 4xx/5xx も）
  allowHttpError(url, status) { this.allowedHttp.push({ url, status }); }
  // 外部のホスト名だが、試験が手元の応答で答える（route で横取りする）もの
  allowHost(host) { this.allowedHosts.add(host); }

  isExternal(urlString) {
    let u;
    try { u = new URL(urlString); } catch (e) { return false; }
    return isHttp(u) && !this.allowedHosts.has(u.host);
  }
  isAllowedHttp(url, status) {
    return this.allowedHttp.some(a => a.url.test(url) && (a.status === undefined || a.status === status));
  }

  async attach(context) {
    this.contexts.push(context);
    await context.exposeBinding("__e2eReportOverflow", ({ page }, info) => {
      this.overflows.push({ ...info, page: page ? page.url() : "" });
    });
    await context.exposeBinding("__e2eShare", ({ page }, data) => { this.shares.push({ page, data }); });
    await context.addInitScript(overflowWatcher);
    await context.addInitScript(shareStub);
    // 外部への通信は送らずに止める（記録は request イベントで行う）
    await context.route(url => this.isExternal(url.toString()), route => route.abort("blockedbyclient"));
    context.on("request", req => { if (this.isExternal(req.url())) this.external.push(req.method() + " " + req.url()); });
    context.on("response", res => {
      if (res.status() >= 400 && !this.isAllowedHttp(res.url(), res.status())) this.httpErrors.push(res.status() + " " + res.request().method() + " " + res.url());
    });
    const watchPage = page => {
      page.on("console", msg => {
        if (!this.watching || msg.type() !== "error") return;
        const text = msg.text();
        const where = (msg.location() && msg.location().url) || "";
        // 4xx/5xx の「Failed to load resource」は応答の側（httpErrors）で、意図したものかを判定する
        if (/Failed to load resource: the server responded with a status of/i.test(text)) return;
        // 外部への通信を止めたときのものは external で記録済み
        if (/Failed to load resource/i.test(text) && this.isExternal(where)) return;
        if (this.allowedConsole.some(re => re.test(text))) return;
        this.consoleErrors.push(text + (where ? "  @ " + where : ""));
      });
      page.on("pageerror", err => {
        if (!this.watching) return;
        const text = String(err && err.stack || err);
        if (this.allowedConsole.some(re => re.test(text))) return;
        this.pageErrors.push(text);
      });
      page.on("websocket", ws => { if (this.isExternal(ws.url())) this.external.push("WebSocket " + ws.url()); });
    };
    context.pages().forEach(watchPage);
    context.on("page", watchPage);
  }

  // 試験の最後：開いているページのはみ出しを測り直す
  async finalCheck(context) {
    for (const page of context.pages()) {
      if (page.isClosed()) continue;
      const info = await page.evaluate(() => window.__e2eOverflowSettled ? window.__e2eOverflowSettled() : null).catch(() => null);
      if (info && !this.overflows.some(o => o.screen === info.screen && o.page === page.url())) this.overflows.push({ ...info, page: page.url() });
    }
  }

  // action（ボタンを押すなど）の中で page が共有シートに渡した内容を返す
  async captureShare(page, action, { timeout = 10000 } = {}) {
    const count = () => this.shares.filter(s => s.page === page).length;
    const before = count();
    await action();
    await expect.poll(count, { timeout, message: "共有（navigator.share）が呼ばれるのを待つ" }).toBeGreaterThan(before);
    return this.shares.filter(s => s.page === page).at(-1).data;
  }

  problems() {
    const out = [];
    const add = (title, list) => { if (list.length) out.push(title + "\n" + list.map(x => "  - " + x).join("\n")); };
    add("外部ホストへの通信", this.external);
    add("コンソールエラー", this.consoleErrors);
    add("捕まえられなかった例外（pageerror）", this.pageErrors);
    add("意図しない HTTP 4xx/5xx", this.httpErrors);
    add("画面の横のはみ出し（html・body の scrollWidth > clientWidth）", this.overflows.map(o =>
      `${o.screen}  scrollWidth=${o.scrollWidth} clientWidth=${o.clientWidth} innerWidth=${o.innerWidth}  はみ出した要素: ${o.offenders.join(" / ") || "(特定できず)"}`));
    return out;
  }
}

export const test = base.extend({
  guard: [async ({}, use, testInfo) => {
    const guard = new Guard(testInfo);
    await use(guard);
    const problems = guard.problems();
    if (problems.length) {
      await testInfo.attach("guard.txt", { body: problems.join("\n\n"), contentType: "text/plain" });
      throw new Error("見張り（guard）が問題を見つけました\n\n" + problems.join("\n\n"));
    }
  }, { auto: true }],

  firstVisit: [false, { option: true }],

  // 既定の context（page もここから作られる）にも見張りを付ける
  context: async ({ context, guard, firstVisit }, use) => {
    await guard.attach(context);
    if (!firstVisit) await context.addInitScript(markGuideSeen);
    await use(context);
    guard.stopWatchingConsole();
    await guard.finalCheck(context);
  },

  // 別の人のブラウザ（同じ画面幅・ブラウザ）を作る
  newPlayer: async ({ browser, guard, viewport, isMobile, hasTouch, locale, baseURL, firstVisit }, use) => {
    const created = [];
    await use(async () => {
      const ctx = await browser.newContext({ viewport, isMobile, hasTouch, locale, baseURL });
      await guard.attach(ctx);
      if (!firstVisit) await ctx.addInitScript(markGuideSeen);
      created.push(ctx);
      return ctx.newPage();
    });
    guard.stopWatchingConsole();
    for (const ctx of created) {
      await guard.finalCheck(ctx);
      await ctx.close();
    }
  }
});
