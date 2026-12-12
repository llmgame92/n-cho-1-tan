// 緊急停止（停止モード）。core の環境変数 MAINTENANCE が "1" のとき（docs/PROTOCOL.md「緊急停止」・docs/OPERATIONS.md の 1-1）。
//   ・index.js：/api/health もほかの /api/* も 503 {ok:false, error:"maintenance"}
//   ・room.js・matchmaker.js：新しい接続は受け付けない。つながっている WebSocket には、次にメッセージ・アラームが届いた時点で
//     {"type":"error","fatal":true,"message":MAINTENANCE_MESSAGE} を送って 4010 で閉じる。対戦は進めない
// 切り替えは wrangler.jsonc の vars.MAINTENANCE を変えて deploy:core（コードの中では切り替えない）。
export const MAINTENANCE_CLOSE = 4010;
export const MAINTENANCE_MESSAGE = "オンライン版をいま一時停止しています";

export function isMaintenance(env) {
  return !!env && env.MAINTENANCE === "1";
}

export function maintenanceResponse(headers) {
  return Response.json({ ok: false, error: "maintenance" }, { status: 503, headers: { "Cache-Control": "no-store", ...(headers || {}) } });
}

// 接続に理由を送って 4010 で閉じる
export function closeForMaintenance(ws) {
  try { ws.send(JSON.stringify({ type: "error", fatal: true, message: MAINTENANCE_MESSAGE })); } catch (e) { /* すでに閉じている */ }
  try { ws.close(MAINTENANCE_CLOSE, "maintenance"); } catch (e) { /* すでに閉じている */ }
}
