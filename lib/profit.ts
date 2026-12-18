import "server-only";
import { q } from "./db";

export const SOURCE_NAMES: Record<string, string> = { store: "الستور", online: "الأونلاين", wholesale: "الجملة", exchange: "استبدالات", loss: "شحن ضايع (مرفوض)" };

export async function monthSummary(month: string) {
  const bySource = await q<{ source: string; revenue: number; cost: number; profit: number; n: number }>(
    "select source, sum(revenue) as revenue, sum(cost) as cost, sum(profit) as profit, count(*)::int as n from profit_entries where month=$1 group by source order by source", [month]);
  const total = bySource.reduce((s, r) => ({ revenue: s.revenue + r.revenue, cost: s.cost + r.cost, profit: s.profit + r.profit }), { revenue: 0, cost: 0, profit: 0 });
  const partners = await q<{ id: number; name: string; partner_share: number }>("select id, name, partner_share from users where role='partner' and active order by partner_share desc, id");
  const shares = partners.map((p) => ({ ...p, amount: Math.round(total.profit * p.partner_share) / 100 }));
  return { bySource, total, shares };
}
