// kimjaedong.com · 공통 유틸 (Cloudflare Pages Functions)

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });

export const bad = (msg, status = 400) => json({ ok: false, error: msg }, status);

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 길이 제한을 둔 문자열 정리 */
export function clean(v, max = 300) {
  if (v === undefined || v === null) return "";
  return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);
}

/** 타이밍 공격을 피하기 위한 비교 */
export function safeEqual(a, b) {
  a = String(a || "");
  b = String(b || "");
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** 한국 시간 기준 날짜 문자열 */
export function kstDay(d = new Date()) {
  return new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
export function kstNow(d = new Date()) {
  return new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
}

export function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "0.0.0.0";
}

/** 유입 경로 분류 */
export function classifyChannel(refHost) {
  if (!refHost) return "direct";
  const h = refHost.toLowerCase();
  if (h.includes("naver")) return "naver";
  if (h.includes("google")) return "google";
  if (h.includes("daum") || h.includes("kakao")) return "daum";
  if (/(instagram|facebook|youtube|threads|tiktok|band|blog)/.test(h)) return "sns";
  if (h.includes("kimjaedong.com")) return "internal";
  return "referral";
}

export function deviceOf(ua) {
  const u = (ua || "").toLowerCase();
  if (/ipad|tablet|playbook|silk/.test(u)) return "tablet";
  if (/mobi|android|iphone|ipod/.test(u)) return "mobile";
  return "desktop";
}

/* ── 관리자 세션 ────────────────────────────────────────── */
const COOKIE = "kjd_admin";

export function sessionCookie(token, maxAge) {
  const parts = [
    `${COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  return parts.join("; ");
}

export function readCookie(request, name = COOKIE) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

/** 세션 유효성 검사 — 유효하면 true */
export async function requireAdmin(context) {
  const { request, env } = context;
  if (!env.DB) return false;
  const token = readCookie(request);
  if (!token) return false;
  const hash = await sha256(token);
  const row = await env.DB.prepare(
    "SELECT expires_at FROM sessions WHERE token_hash = ?1"
  ).bind(hash).first();
  if (!row) return false;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(hash).run();
    return false;
  }
  return true;
}

/** 관리자 라우트 공통 가드 */
export async function guard(context) {
  if (!context.env.DB) return bad("데이터베이스가 연결되지 않았습니다. Cloudflare에서 D1 바인딩(DB)을 설정해 주십시오.", 503);
  if (!(await requireAdmin(context))) return bad("로그인이 필요합니다.", 401);
  return null;
}
