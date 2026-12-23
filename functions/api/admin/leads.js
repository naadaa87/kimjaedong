// /api/admin/leads — GET 목록 · PATCH 상태·메모 수정 · DELETE 삭제
import { json, bad, guard, clean, kstNow } from "../../_lib.js";

const STATUS = ["new", "contacted", "hold", "done", "drop"];

export async function onRequestGet(context) {
  const blocked = await guard(context);
  if (blocked) return blocked;
  const { env, request } = context;
  const url = new URL(request.url);

  const status = url.searchParams.get("status") || "";
  const kind = url.searchParams.get("kind") || "";
  const term = clean(url.searchParams.get("q"), 60);
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
  const size = Math.min(100, Math.max(10, parseInt(url.searchParams.get("size") || "30", 10)));

  const where = [];
  const bind = [];
  if (STATUS.includes(status)) { bind.push(status); where.push(`status = ?${bind.length}`); }
  if (kind === "join" || kind === "inquiry") { bind.push(kind); where.push(`kind = ?${bind.length}`); }
  if (term) {
    bind.push(`%${term}%`);
    const i = bind.length;
    where.push(`(name LIKE ?${i} OR phone LIKE ?${i} OR email LIKE ?${i} OR message LIKE ?${i} OR expertise LIKE ?${i})`);
  }
  const clause = where.length ? "WHERE " + where.join(" AND ") : "";

  const total = await env.DB.prepare(`SELECT COUNT(*) c FROM leads ${clause}`).bind(...bind).first();
  const rows = await env.DB.prepare(
    `SELECT id, created_at, kind, name, phone, email, region, interest, expertise,
            message, channel, landing, status, memo, agree_marketing, updated_at
     FROM leads ${clause} ORDER BY id DESC LIMIT ?${bind.length + 1} OFFSET ?${bind.length + 2}`
  ).bind(...bind, size, (page - 1) * size).all();

  return json({ ok: true, total: total?.c || 0, page, size, rows: rows.results || [] });
}

export async function onRequestPatch(context) {
  const blocked = await guard(context);
  if (blocked) return blocked;
  const { env, request } = context;

  let body = {};
  try { body = await request.json(); } catch { return bad("요청 형식이 올바르지 않습니다."); }

  const id = parseInt(body.id, 10);
  if (!id) return bad("대상을 찾을 수 없습니다.");

  const sets = [];
  const bind = [];
  if (body.status !== undefined) {
    if (!STATUS.includes(body.status)) return bad("상태값이 올바르지 않습니다.");
    bind.push(body.status); sets.push(`status = ?${bind.length}`);
  }
  if (body.memo !== undefined) {
    bind.push(clean(body.memo, 2000)); sets.push(`memo = ?${bind.length}`);
  }
  if (!sets.length) return bad("변경할 내용이 없습니다.");

  bind.push(kstNow()); sets.push(`updated_at = ?${bind.length}`);
  bind.push(id);

  await env.DB.prepare(`UPDATE leads SET ${sets.join(", ")} WHERE id = ?${bind.length}`).bind(...bind).run();
  return json({ ok: true });
}

export async function onRequestDelete(context) {
  const blocked = await guard(context);
  if (blocked) return blocked;
  const { env, request } = context;
  const id = parseInt(new URL(request.url).searchParams.get("id") || "0", 10);
  if (!id) return bad("대상을 찾을 수 없습니다.");
  await env.DB.prepare("DELETE FROM leads WHERE id = ?1").bind(id).run();
  return json({ ok: true });
}
