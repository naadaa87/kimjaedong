// GET /api/admin/stats?days=30 — KPI 집계
import { json, guard, kstDay } from "../../_lib.js";

const shiftDay = (base, n) => {
  const d = new Date(base + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export async function onRequestGet(context) {
  const blocked = await guard(context);
  if (blocked) return blocked;
  const { env, request } = context;

  const url = new URL(request.url);
  let days = parseInt(url.searchParams.get("days") || "30", 10);
  if (![7, 30, 90].includes(days)) days = 30;

  const today = kstDay();
  const from = shiftDay(today, -(days - 1));
  const prevFrom = shiftDay(today, -(days * 2 - 1));
  const prevTo = shiftDay(today, -days);
  const monthFrom = today.slice(0, 8) + "01";

  const q = (sql, ...b) => env.DB.prepare(sql).bind(...b);

  const [
    cur, prev, curLeads, prevLeads, series, leadSeries,
    channels, devices, pages, statuses, interests, kinds, goals, totals,
  ] = await Promise.all([
    q("SELECT COUNT(DISTINCT visitor) v, COUNT(*) pv FROM visits WHERE day >= ?1", from).first(),
    q("SELECT COUNT(DISTINCT visitor) v, COUNT(*) pv FROM visits WHERE day >= ?1 AND day <= ?2", prevFrom, prevTo).first(),
    q("SELECT COUNT(*) c FROM leads WHERE substr(created_at,1,10) >= ?1", from).first(),
    q("SELECT COUNT(*) c FROM leads WHERE substr(created_at,1,10) >= ?1 AND substr(created_at,1,10) <= ?2", prevFrom, prevTo).first(),
    q("SELECT day, COUNT(DISTINCT visitor) v, COUNT(*) pv FROM visits WHERE day >= ?1 GROUP BY day", from).all(),
    q("SELECT substr(created_at,1,10) day, COUNT(*) c FROM leads WHERE substr(created_at,1,10) >= ?1 GROUP BY day", from).all(),
    q("SELECT COALESCE(channel,'direct') k, COUNT(DISTINCT visitor) c FROM visits WHERE day >= ?1 GROUP BY k ORDER BY c DESC", from).all(),
    q("SELECT COALESCE(device,'desktop') k, COUNT(DISTINCT visitor) c FROM visits WHERE day >= ?1 GROUP BY k ORDER BY c DESC", from).all(),
    q("SELECT path k, COUNT(*) c FROM visits WHERE day >= ?1 GROUP BY k ORDER BY c DESC LIMIT 12", from).all(),
    q("SELECT status k, COUNT(*) c FROM leads GROUP BY k").all(),
    q("SELECT COALESCE(NULLIF(interest,''),'미기재') k, COUNT(*) c FROM leads WHERE substr(created_at,1,10) >= ?1 GROUP BY k ORDER BY c DESC", from).all(),
    q("SELECT kind k, COUNT(*) c FROM leads WHERE substr(created_at,1,10) >= ?1 GROUP BY k", from).all(),
    q("SELECT key, value FROM settings WHERE key IN ('goal_monthly_leads','goal_monthly_visitors')").all(),
    q("SELECT (SELECT COUNT(*) FROM leads) leads, (SELECT COUNT(*) FROM leads WHERE status='new') fresh, (SELECT COUNT(*) FROM leads WHERE substr(created_at,1,10) >= ?1) month_leads, (SELECT COUNT(DISTINCT visitor) FROM visits WHERE day >= ?1) month_visitors", monthFrom).first(),
  ]);

  // 날짜 축을 빠짐없이 채움
  const vMap = Object.fromEntries((series.results || []).map((r) => [r.day, r]));
  const lMap = Object.fromEntries((leadSeries.results || []).map((r) => [r.day, r.c]));
  const daily = [];
  for (let i = 0; i < days; i++) {
    const d = shiftDay(from, i);
    daily.push({
      day: d,
      visitors: vMap[d] ? vMap[d].v : 0,
      pageviews: vMap[d] ? vMap[d].pv : 0,
      leads: lMap[d] || 0,
    });
  }

  const goal = Object.fromEntries((goals.results || []).map((r) => [r.key, Number(r.value) || 0]));
  const visitors = cur?.v || 0;
  const leadCount = curLeads?.c || 0;

  const delta = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : null);

  return json({
    ok: true,
    range: { from, to: today, days },
    summary: {
      visitors,
      pageviews: cur?.pv || 0,
      leads: leadCount,
      conversion: visitors > 0 ? Math.round((leadCount / visitors) * 1000) / 10 : 0,
      delta: {
        visitors: delta(visitors, prev?.v || 0),
        pageviews: delta(cur?.pv || 0, prev?.pv || 0),
        leads: delta(leadCount, prevLeads?.c || 0),
      },
    },
    daily,
    channels: channels.results || [],
    devices: devices.results || [],
    pages: pages.results || [],
    statuses: statuses.results || [],
    interests: interests.results || [],
    kinds: kinds.results || [],
    board: {
      totalLeads: totals?.leads || 0,
      newLeads: totals?.fresh || 0,
      monthLeads: totals?.month_leads || 0,
      monthVisitors: totals?.month_visitors || 0,
      goalLeads: goal.goal_monthly_leads || 0,
      goalVisitors: goal.goal_monthly_visitors || 0,
    },
  });
}
