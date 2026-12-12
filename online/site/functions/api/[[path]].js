// /api/* を core の Worker（Durable Objects）へ渡す。WebSocket もそのまま通る。
export const onRequest = ({ request, env }) => env.CORE.fetch(request);
