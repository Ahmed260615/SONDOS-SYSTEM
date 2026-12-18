import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { PageHead, Stat, Badge } from "@/components/ui";

export default async function Inventory({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireUser();
  const term = ((await searchParams).q ?? "").trim();
  const rows = await q(`select m.id, m.name, m.code, v.color, v.size, v.sku,
      count(*) filter (where p.status='in_stock' and l.code='factory')::int as factory,
      count(*) filter (where p.status='in_stock' and l.code='store')::int as store,
      count(*) filter (where p.status in ('in_transit'))::int as transit,
      count(*) filter (where p.status in ('reserved','with_courier'))::int as orders,
      count(*) filter (where p.status='labelled')::int as labelled
    from variants v join models m on m.id=v.model_id left join pieces p on p.variant_id=v.id left join locations l on l.id=p.location_id
    where m.active and ($1 = '' or m.name ilike '%'||$1||'%' or m.code ilike '%'||$1||'%' or v.sku ilike '%'||$1||'%')
    group by 1,2,3,4,5,6 order by m.name, v.color, v.size`, [term]);
  const sum = (k: string) => rows.reduce((s, r) => s + r[k], 0);
  return (
    <>
      <PageHead kicker="لحظي" title="المخزون" sub="كل رقم هنا عبارة عن قطع اتعملها سكان فعلاً">
        <form className="row"><input className="input" name="q" defaultValue={term} placeholder="اسم أو كود" /><button className="btn ghost">بحث</button></form>
      </PageHead>
      <div className="grid g4">
        <Stat label="في المصنع" value={sum("factory")} />
        <Stat label="في الستور" value={sum("store")} />
        <Stat label="في الطريق بين المكانين" value={sum("transit")} />
        <Stat label="محجوز / مع الشحن" value={sum("orders")} />
      </div>
      <div className="section table-wrap">
        <table className="t">
          <thead><tr><th>الموديل</th><th>اللون</th><th>المقاس</th><th className="r">المصنع</th><th className="r">الستور</th><th className="r">في الطريق</th><th className="r">أوردرات</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.sku}>
              <td><Link href={`/models/${r.id}`}>{r.name}</Link></td><td>{r.color}</td><td>{r.size}</td>
              <td className="r num">{r.factory || <span className="muted">0</span>}</td>
              <td className="r num">{r.store ? r.store : <Badge tone="bad">0</Badge>}</td>
              <td className="r num">{r.transit || ""}</td><td className="r num">{r.orders || ""}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}
