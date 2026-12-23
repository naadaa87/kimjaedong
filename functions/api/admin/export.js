// GET /api/admin/export — 신청 목록 CSV 내려받기 (엑셀에서 바로 열림)
import { guard, kstDay } from "../../_lib.js";

const HEAD = ["번호", "접수일시", "구분", "이름", "연락처", "이메일", "지역",
  "관심 분야", "전문 분야", "내용", "유입 경로", "처음 들어온 페이지",
  "상태", "메모", "소식 수신", "최종 수정"];

const STATUS_KO = { new: "신규", contacted: "연락완료", hold: "보류", done: "완료", drop: "종료" };

const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export async function onRequestGet(context) {
  const blocked = await guard(context);
  if (blocked) return blocked;

  const rows = await context.env.DB.prepare(
    `SELECT id, created_at, kind, name, phone, email, region, interest, expertise,
            message, channel, landing, status, memo, agree_marketing, updated_at
     FROM leads ORDER BY id DESC`
  ).all();

  const lines = [HEAD.map(esc).join(",")];
  for (const r of rows.results || []) {
    lines.push([
      r.id, r.created_at, r.kind === "join" ? "파트너 등록" : "문의",
      r.name, r.phone, r.email, r.region, r.interest, r.expertise,
      r.message, r.channel, r.landing,
      STATUS_KO[r.status] || r.status, r.memo,
      r.agree_marketing ? "동의" : "", r.updated_at,
    ].map(esc).join(","));
  }

  // 엑셀이 한글을 깨뜨리지 않도록 BOM을 붙입니다
  return new Response("\uFEFF" + lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="kimjaedong-leads-${kstDay()}.csv"`,
      "cache-control": "no-store",
    },
  });
}
