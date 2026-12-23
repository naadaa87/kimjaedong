// /api/admin/auth — GET 세션 확인 · POST 로그인 · DELETE 로그아웃
import {
  json, bad, sha256, safeEqual, clean, kstNow, clientIp,
  sessionCookie, readCookie, requireAdmin,
} from "../../_lib.js";

const DAYS = 7;
const MAX_FAIL = 7;          // 1시간 내 허용 실패 횟수
const WINDOW = 3600 * 1000;

export async function onRequestGet(context) {
  const ok = await requireAdmin(context);
  return json({ ok, configured: Boolean(context.env.DB && context.env.ADMIN_PASSWORD) });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) return bad("D1 데이터베이스(DB) 바인딩이 설정되지 않았습니다.", 503);
  if (!env.ADMIN_PASSWORD) return bad("관리자 비밀번호(ADMIN_PASSWORD)가 설정되지 않았습니다.", 503);

  let body = {};
  try { body = await request.json(); } catch { return bad("요청 형식이 올바르지 않습니다."); }

  const ipKey = "lockout:" + (await sha256(clientIp(request) + "|" + (env.SALT || "kjd"))).slice(0, 24);
  const rec = await env.DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(ipKey).first();
  let fails = 0, since = Date.now();
  if (rec && rec.value) {
    const [c, t] = rec.value.split("|");
    if (Date.now() - Number(t) < WINDOW) { fails = Number(c); since = Number(t); }
  }
  if (fails >= MAX_FAIL) {
    return bad("로그인 시도가 많습니다. 1시간 뒤에 다시 시도해 주십시오.", 429);
  }

  if (!safeEqual(clean(body.password, 200), env.ADMIN_PASSWORD)) {
    await env.DB.prepare(
      "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2"
    ).bind(ipKey, `${fails + 1}|${since}`).run();
    await new Promise((r) => setTimeout(r, 600));
    return bad("비밀번호가 올바르지 않습니다.", 401);
  }

  await env.DB.prepare("DELETE FROM settings WHERE key = ?1").bind(ipKey).run();

  const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const expires = new Date(Date.now() + DAYS * 86400 * 1000);
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, created_at, expires_at, ua) VALUES (?1,?2,?3,?4)"
  ).bind(await sha256(token), kstNow(), expires.toISOString(), clean(request.headers.get("user-agent"), 200)).run();

  // 만료된 세션 정리
  context.waitUntil(
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?1").bind(new Date().toISOString()).run().catch(() => {})
  );

  return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, DAYS * 86400) });
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  const token = readCookie(request);
  if (token && env.DB) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(await sha256(token)).run();
  }
  return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
}
