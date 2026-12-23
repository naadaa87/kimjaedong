// POST /api/leads — 파트너 등록 · 문의 접수
import { json, bad, clean, sha256, kstNow, kstDay, clientIp, classifyChannel } from "../_lib.js";

const KINDS = ["join", "inquiry"];
const INTERESTS = ["물건 상담", "공실 상가", "사업 파트너", "전문가 참여", "인재 지원", "기타"];

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) return bad("접수 시스템이 아직 연결되지 않았습니다. 대표전화 1555-5335로 연락해 주십시오.", 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return bad("요청 형식이 올바르지 않습니다.");
  }

  // 봇 차단 — 사람 눈에 보이지 않는 입력란이 채워져 있으면 거부
  if (clean(body.website, 50)) return json({ ok: true });

  const kind = KINDS.includes(body.kind) ? body.kind : "join";
  const name = clean(body.name, 40);
  const phone = clean(body.phone, 30);
  const email = clean(body.email, 120);
  const region = clean(body.region, 40);
  const interest = INTERESTS.includes(body.interest) ? body.interest : clean(body.interest, 40);
  const expertise = clean(body.expertise, 200);
  const message = clean(body.message, 2000);
  const landing = clean(body.landing, 200);

  if (name.length < 2) return bad("이름을 2자 이상 입력해 주십시오.");
  if (!/^[0-9+\-\s()]{9,}$/.test(phone)) return bad("연락처를 다시 확인해 주십시오.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad("이메일 형식을 확인해 주십시오.");
  if (!body.agree_privacy) return bad("개인정보 수집·이용에 동의해 주셔야 접수됩니다.");

  const ip = clientIp(request);
  const ipHash = await sha256(ip + "|" + (env.SALT || "kjd") + "|" + kstDay());

  // 같은 사용자의 반복 제출 제한 (1시간에 5건)
  const since = new Date(Date.now() - 3600 * 1000);
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS c FROM leads WHERE ip_hash = ?1 AND created_at > ?2"
  ).bind(ipHash, kstNow(since)).first();
  if (recent && recent.c >= 5) return bad("잠시 후 다시 시도해 주십시오.", 429);

  let refHost = "";
  try { refHost = new URL(clean(body.referrer, 300)).hostname; } catch { refHost = ""; }

  await env.DB.prepare(
    `INSERT INTO leads
     (created_at, kind, name, phone, email, region, interest, expertise, message,
      channel, landing, status, agree_marketing, ip_hash, ua)
     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,'new',?12,?13,?14)`
  ).bind(
    kstNow(), kind, name, phone, email, region, interest, expertise, message,
    classifyChannel(refHost), landing,
    body.agree_marketing ? 1 : 0, ipHash, clean(request.headers.get("user-agent"), 200)
  ).run();

  // 알림 메일 (Resend 환경변수가 설정된 경우에만)
  if (env.RESEND_API_KEY && env.NOTIFY_EMAIL) {
    const label = kind === "join" ? "파트너 등록" : "문의";
    context.waitUntil(
      fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${env.RESEND_API_KEY}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from: env.NOTIFY_FROM || "kimjaedong.com <onboarding@resend.dev>",
          to: [env.NOTIFY_EMAIL],
          subject: `[kimjaedong.com] ${label} · ${name}`,
          text:
            `구분: ${label}\n이름: ${name}\n연락처: ${phone}\n이메일: ${email || "-"}\n` +
            `지역: ${region || "-"}\n관심 분야: ${interest || "-"}\n전문 분야: ${expertise || "-"}\n\n` +
            `${message || "-"}\n\n접수: ${kstNow()}`,
        }),
      }).catch(() => {})
    );
  }

  return json({ ok: true });
}
