import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q, one } from "@/lib/db";
import { egp } from "@/lib/format";
import { PageHead, Stat, Badge, Empty } from "@/components/ui";

export default async function Reports({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await requireUser("partner");
  const days = Math.min(Number((await searchParams).days) || 30, 365);
  const since = `now() - interval '${days} days'`;
  const channels = await q(`
    select 'الستور' as ch, count(*)::int as pieces, coalesce(sum(si.price),0) as revenue, coalesce(sum(si.price - si.factory_price),0) as profit
      from sale_items si join sales s on s.id=si.sale_id where s.status='done' and not si.exchanged and s.created_at > ${since}
    union all
    select 'الأونلاين', count(*)::int, coalesce(sum(op.price),0), coalesce(sum(op.price - op.factory_price),0)
      from order_pieces op join orders o on o.id=op.order_id where o.status='delivered' and o.closed_at > ${since}
    union all
    select 'الجملة', count(*)::int, coalesce(sum(wp.price),0), coalesce(sum(wp.price - wp.factory_price),0)
      from wholesale_pieces wp join wholesale_orders w on w.id=wp.order_id where w.status='delivered' and w.delivered_at > ${since}`);
  const top = await q(`select m.id, m.name, m.code, count(*)::int as sold from movements mv join pieces p on p.id=mv.piece_id join variants v on v.id=p.variant_id join models m on m.id=v.model_id
    where mv.kind in ('sold','sold_wholesale') and mv.created_at > ${since} group by 1,2,3 order by sold desc limit 10`);
  const slow = await q(`select m.id, m.name, m.code, count(*)::int as stock from pieces p join variants v on v.id=p.variant_id join models m on m.id=v.model_id
    where p.status='in_stock' and m.id not in (select v2.model_id from movements mv join pieces p2 on p2.id=mv.piece_id join variants v2 on v2.id=p2.variant_id where mv.kind in ('sold','sold_wholesale') and mv.created_at > ${since})
    group by 1,2,3 order by stock desc limit 10`);
  const sizes = await q(`select v.size, count(*)::int as sold from movements mv join pieces p on p.id=mv.piece_id join variants v on v.id=p.variant_id
    where mv.kind in ('sold','sold_wholesale') and mv.created_at > ${since} group by 1 order by sold desc`);
  const control = (await one(`select
      (select coalesce(sum(discount),0) from sales where status='done' and created_at > ${since}) as discounts,
      (select count(*)::int from sales where status='cancelled' and created_at > ${since}) as cancelled,
      (select count(*)::int from transfers where status='received_with_diff' and received_at > ${since}) as transfer_diffs,
      (select count(*)::int from pieces where status='lost' and updated_at > ${since}) as lost,
      (select count(*)::int from pieces where status='labelled' and created_at < now() - interval '2 days') as stale_labels,
      (select count(*)::int from orders where status='refused' and shipped_at > ${since}) as refused,
      (select count(*)::int from orders where status in ('delivered','refused','returned') and shipped_at > ${since}) as shipped,
      (select count(*)::int from exchanges where created_at > ${since}) as exchanges`))!;
  const maxSize = Math.max(1, ...sizes.map((s) => s.sold));
  return (
    <>
      <PageHead kicker="الشركاء" title="التقارير" sub={`آخر ${days} يوم`}>
        {[7, 30, 90].map((d) => <Link key={d} href={`/reports?days=${d}`} className={"btn sm " + (d === days ? "" : "ghost")}>{d} يوم</Link>)}
      </PageHead>
      <div className="grid g3">
        {channels.map((c) => <Stat key={c.ch} label={c.ch} value={egp(c.revenue)} unit="ج.م" hint={`${c.pieces} قطعة · ربح ${egp(c.profit)}`} />)}
      </div>

      <div className="section">
        <h2>مؤشرات الضبط</h2>
        <div className="grid g4">
          <Stat label="خصومات اتدت" value={egp(control.discounts)} unit="ج.م" />
          <Stat label="فواتير اتلغت" value={control.cancelled} />
          <Stat label="تحويلات بعجز" value={control.transfer_diffs} />
          <Stat label="قطع مفقودة" value={control.lost} />
          <Stat label="ليبلز من غير سكان (+يومين)" value={control.stale_labels} hint="قطع اتطبعلها ليبل وما دخلتش المخزن" />
          <Stat label="نسبة رفض الأونلاين" value={control.shipped ? Math.round((control.refused / control.shipped) * 100) + "%" : "—"} />
          <Stat label="استبدالات" value={control.exchanges} />
        </div>
      </div>

      <div className="section grid g2" style={{ alignItems: "start" }}>
        <div>
          <h2>الأكثر مبيعاً</h2>
          <div className="list">{top.length === 0 && <Empty>مفيش مبيعات</Empty>}{top.map((m, i) => <Link className="item" key={m.id} href={`/models/${m.id}`}><span><span className="muted num">{i + 1}.</span> {m.name}</span><span className="num">{m.sold}</span></Link>)}</div>
        </div>
        <div>
          <h2>راكد (متاح وما اتباعش في الفترة)</h2>
          <div className="list">{slow.length === 0 && <Empty>مفيش راكد</Empty>}{slow.map((m) => <Link className="item" key={m.id} href={`/models/${m.id}`}><span>{m.name} <span className="mono muted">{m.code}</span></span><Badge tone="warn">{m.stock} قطعة</Badge></Link>)}</div>
        </div>
      </div>
      <div className="section">
        <h2>المبيعات حسب المقاس</h2>
        <div className="card stack">
          {sizes.length === 0 && <Empty>مفيش</Empty>}
          {sizes.map((s) => (
            <div key={s.size} className="row">
              <span className="mono" style={{ width: 44 }}>{s.size}</span>
              <div style={{ flex: 1, height: 10, background: "var(--line-soft)", borderRadius: 2 }}><div style={{ width: `${(s.sold / maxSize) * 100}%`, height: "100%", background: "var(--olive)", borderRadius: 2 }} /></div>
              <span className="num" style={{ width: 40, textAlign: "end" }}>{s.sold}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="section row wrap">
        {["inventory", "sales", "orders", "audit"].map((k) => <a key={k} className="btn ghost sm" href={`/api/export/${k}`}>تصدير {{ inventory: "المخزون", sales: "الفواتير", orders: "الأوردرات", audit: "سجل العمليات" }[k]}</a>)}
      </div>
    </>
  );
}
