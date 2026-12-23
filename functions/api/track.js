// POST /api/track — 방문 수집 (개인정보 저장 없음)
import { json, clean, sha256, kstDay, kstNow, clientIp, classifyChannel, deviceOf } from "../_lib.js";

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) return json({ ok: true });

  let body = {};
  try { body = await request.json(); } catch { /* 무시 */ }

  const ua = request.headers.get("user-agent") || "";
  // 검색 로봇은 집계에서 제외
  if (/bot|crawler|spider|slurp|bingpreview|facebookexternalhit|lighthouse|headless/i.test(ua)) {
    return json({ ok: true });
  }

  let path = clean(body.path, 200) || "/";
  if (!path.startsWith("/")) path = "/" + path;

  let refHost = "";
  try { refHost = new URL(clean(body.referrer, 300)).hostname; } catch { refHost = ""; }
  const channel = classifyChannel(refHost);
  if (channel === "internal") return json({ ok: true }); // 사이트 내 이동은 유입으로 세지 않음

  const day = kstDay();
  const visitor = (await sha256(clientIp(request) + "|" + ua + "|" + (env.SALT || "kjd") + "|" + day)).slice(0, 32);

  try {
    await env.DB.prepare(
      "INSERT INTO visits (day, ts, path, ref_host, channel, device, visitor) VALUES (?1,?2,?3,?4,?5,?6,?7)"
    ).bind(day, kstNow(), path, refHost, channel, deviceOf(ua), visitor).run();
  } catch { /* 수집 실패가 화면에 영향을 주지 않도록 함 */ }

  return json({ ok: true });
}
