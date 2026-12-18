import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { monthOf } from "@/lib/core";
import { monthSummary, SOURCE_NAMES } from "@/lib/profit";
import { egp, dt, monthName } from "@/lib/format";
import { PageHead, Stat, Badge, Flash, Empty } from "@/components/ui";
import { Icon } from "@/components/icons";
import { requestClose } from "./actions";

export default async function Profits({ searchParams }: { searchParams: Promise<{ month?: string; err?: string; ok?: string }> }) {
  await requireUser("partner");
  const sp = await searchParams;
  const month = sp.month ?? monthOf();
  const { bySource, total } = await monthSummary(month);
  const close = await one("select * from month_closes where month=$1", [month]);
  const months = (await q<{ month: string }>("select distinct month from profit_entries union select $1 order by 1 desc", [monthOf()])).map((m) => m.month);
  const entries = await q("select * from profit_entries where month=$1 order by id desc limit 60", [month]);
  const pendingCod = (await one<{ v: number }>(`select coalesce(sum(subtotal-discount),0) as v from orders where status in ('with_courier','delivered') and settlement_id is null and payment='cod'`))!.v;
  const pendingWs = (await one<{ v: number }>(`select coalesce(sum((o.total-o.factory_cost) * (1 - (select coalesce(sum(amount),0) from wholesale_payments where order_id=o.id)/nullif(o.total,0))),0) as v from wholesale_orders o where status='delivered'`))!.v;
  return (
    <>
      <PageHead kicker="الشركاء" title={`أرباح ${monthName(month)}`} sub="الربح بيتحسب لما الفلوس تتحصّل فعلاً: الستور فوراً، الأونلاين لما شركة الشحن تورّد، والجملة مع كل دفعة بالنسبة">
        <form className="row"><select className="input" name="month" defaultValue={month}>{months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select><button className="btn ghost">عرض</button></form>
        <a className="btn ghost" href={`/api/export/profits?month=${month}`}><Icon name="log" />Excel</a>
      </PageHead>
      <Flash sp={sp} />
      <div className="grid g3">
        <Stat label="المبيعات المحصّلة" value={egp(total.revenue)} unit="ج.م" />
        <Stat label="تكلفة المصنع" value={egp(total.cost)} unit="ج.م" />
        <Stat label="صافي الربح" value={egp(total.profit)} unit="ج.م" />
      </div>

      <div className="section grid g2" style={{ alignItems: "start" }}>
        <div>
          <h2>تقفيل الشهر</h2>
          <div className="card">
            {close?.status === "closed" ? <div className="row"><Badge tone="ok">الشهر مقفول</Badge><span className="small muted">{dt(close.closed_at)} · محدش يقدر يعدّل فيه</span></div>
              : close?.status === "pending" ? <Badge tone="warn">مستني موافقة التلاتة على التقفيل</Badge>
              : month < monthOf() ? (
                <form action={requestClose} className="between wrap"><span className="small muted">بعد ما التلاتة يوافقوا، الشهر بيتقفل نهائي.</span><input type="hidden" name="month" value={month} /><button className="btn">اطلب تقفيل الشهر</button></form>
              ) : <span className="small muted">الشهر لسه شغال. التقفيل بيكون بعد ما يخلص.</span>}
          </div>
        </div>
        <div>
          <h2>حسب القناة</h2>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>القناة</th><th className="r">مبيعات</th><th className="r">تكلفة</th><th className="r">ربح</th></tr></thead>
              <tbody>{bySource.length === 0 ? <tr><td colSpan={4}><Empty>مفيش حركة</Empty></td></tr> : bySource.map((r) => (
                <tr key={r.source}><td>{SOURCE_NAMES[r.source] ?? r.source}</td><td className="r num">{egp(r.revenue)}</td><td className="r num">{egp(r.cost)}</td><td className="r num">{egp(r.profit)}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="note" style={{ marginTop: 12 }}>
            لسه مش محسوب: مبيعات أونلاين مع شركة الشحن <b className="num">{egp(pendingCod)}</b> ج.م، وربح جملة عند التجار <b className="num">{egp(pendingWs)}</b> ج.م. هيدخلوا الشهر اللي الفلوس توصل فيه.
          </div>
        </div>
      </div>

      <div className="section">
        <h2>الحركات</h2>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>التاريخ</th><th>القناة</th><th>البيان</th><th className="r">مبيعات</th><th className="r">تكلفة</th><th className="r">ربح</th></tr></thead>
            <tbody>{entries.map((e) => (
              <tr key={e.id}><td className="small">{dt(e.created_at)}</td><td>{SOURCE_NAMES[e.source] ?? e.source}</td><td className="small">{e.note}</td><td className="r num">{egp(e.revenue)}</td><td className="r num">{egp(e.cost)}</td><td className="r num">{egp(e.profit)}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <p className="small muted"><Link href={`/api/export/profits?month=${month}`}>نزّل كل الحركات</Link></p>
      </div>
    </>
  );
}
