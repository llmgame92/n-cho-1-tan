// プロジェクト（ブラウザ×画面幅）をまたいだ排他ロック。
// ランダムマッチの待ち合わせはサーバー全体で1つなので、並列に走るほかの試験の人と組まないよう、
// 待ち行列に入ってから部屋が決まるまでの間だけ、このロックで1つずつにする。
// ロックはフォルダを作れたかどうか（mkdir は原子的）で取る。置き場所は global-setup.js が実行ごとに作る。
import { mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const STALE_MS = 3 * 60 * 1000; // 落ちた試験が残したロックは、この時間で奪ってよい

export async function acquireLock(name, { timeout = 5 * 60 * 1000 } = {}) {
  const dir = process.env.E2E_LOCK_DIR;
  if (!dir) throw new Error("E2E_LOCK_DIR がありません（playwright.config.js の globalSetup を通して実行してください）");
  const path = join(dir, name + ".lock");
  const start = Date.now();
  for (;;) {
    try {
      mkdirSync(path);
      writeFileSync(join(path, "owner"), String(process.pid));
      let released = false;
      return () => { if (!released) { released = true; rmSync(path, { recursive: true, force: true }); } };
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      try { if (Date.now() - statSync(path).mtimeMs > STALE_MS) { rmSync(path, { recursive: true, force: true }); continue; } } catch (e2) { /* 消えた */ }
      if (Date.now() - start > timeout) throw new Error(`ロック ${name} を ${timeout}ms 待っても取れませんでした`);
      await new Promise(r => setTimeout(r, 250));
    }
  }
}
