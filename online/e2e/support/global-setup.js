// 実行ごとに1回：プロジェクトをまたいだロック（lock.js）の置き場所を作り、終わったら消す。
// ここで設定した環境変数はワーカーにも引き継がれる。
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export default async function globalSetup() {
  const dir = mkdtempSync(join(tmpdir(), "n1tan-e2e-lock-"));
  process.env.E2E_LOCK_DIR = dir;
  return async () => { rmSync(dir, { recursive: true, force: true }); };
}
