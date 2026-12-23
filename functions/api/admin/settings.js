// /api/admin/settings — GET 조회 · POST 저장 (KPI 목표)
import { json, bad, guard } from "../../_lib.js";

const KEYS = ["goal_monthly_leads", "goal_monthly_visitors"];

export async function onRequestGet(context) {
  const blocked = await guard(context);
  if (blocked) return blocked;
  const rows = await context.env.DB.prepare(
    `SELECT key, value FROM settings WHERE key IN ('${KEYS.join("','")}')`
  ).all();
  return json({ ok: true, settings: Object.fromEntries((rows.results || []).map((r) => [r.key, r.value])) });
}

export async function onRequestPost(context) {
  const blocked = await guard(context);
  if (blocked) return blocked;

  let body = {};
  try { body = await context.request.json(); } catch { return bad("요청 형식이 올바르지 않습니다."); }

  const stmts = [];
  for (const k of KEYS) {
    if (body[k] === undefined) continue;
    const v = Math.max(0, Math.min(10000000, parseInt(body[k], 10) || 0));
    stmts.push(
      context.env.DB.prepare(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2"
      ).bind(k, String(v))
    );
  }
  if (!stmts.length) return bad("저장할 값이 없습니다.");
  await context.env.DB.batch(stmts);
  return json({ ok: true });
}
