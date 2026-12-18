import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { monthOf } from "@/lib/core";
import { monthSummary, SOURCE_NAMES } from "@/lib/profit";
import { egp, dt, monthName } from "@/lib/format";
import { PageHead, Stat, Badge } from "@/components/ui";
import { PrintBtn } from "../sales/[id]/print";

/** Profit split per partner. Visible to admins only. */
export default async function Shares({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser("partner");
  if (!user.is_admin) redirect("/?err=" + encodeURIComponent("الصفحة دي للأدمنز بس"));
  const month = (await searchParams).month ?? monthOf();
  const { bySource, total, shares } = await monthSummary(month);
  const close = await one("select * from month_closes where month=$1", [month]);
  const months = (await q<{ month: string }>("select distinct month from profit_entries union select $1 order by 1 desc limit 12", [monthOf()])).map((m) => m.month);
  const history = await q<{ month: string; profit: number }>("select month, sum(profit) as profit from profit_entries group by month order by month desc limit 12");
  return (
    <>
      <PageHead kicker="للأدمنز بس" title={`تقسيم أرباح ${monthName(month)}`} sub="نصيب كل شريك من صافي الربح المحصّل في الشهر">
        <form className="row no-print"><select className="input" name="month" defaultValue={month}>{months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select><button className="btn ghost">عرض</button></form>
        <span className="no-print"><PrintBtn /></span>
      </PageHead>
      <div className="grid g3">
        <Stat label="صافي الربح" value={egp(total.profit)} unit="ج.م" />
        <Stat label="المبيعات المحصّلة" value={egp(total.revenue)} unit="ج.م" />
        <div className="card stat"><div className="label">حالة الشهر</div><div style={{ marginTop: 10 }}>
          {close?.status === "closed" ? <Badge tone="ok">مقفول · {dt(close.closed_at)}</Badge> : close?.status === "pending" ? <Badge tone="warn">مستني موافقة التقفيل</Badge> : <Badge>مفتوح · الأرقام لسه بتتغير</Badge>}
        </div></div>
      </div>

      <div className="section">
        <h2>نصيب كل شريك</h2>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>الشريك</th><th className="r">النسبة</th><th className="r">النصيب</th></tr></thead>
            <tbody>
              {shares.map((s) => <tr key={s.id}><td>{s.name}</td><td className="r num">{s.partner_share}%</td><td className="r num" style={{ fontSize: 20 }}>{egp(s.amount)}</td></tr>)}
              <tr><td><b>الإجمالي</b></td><td className="r num">{shares.reduce((t, s) => t + s.partner_share, 0)}%</td><td className="r num" style={{ fontSize: 20 }}>{egp(shares.reduce((t, s) => t + s.amount, 0))}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="section grid g2" style={{ alignItems: "start" }}>
        <div>
          <h2>الربح جاي منين</h2>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>القناة</th><th className="r">ربح</th>{shares.map((s) => <th key={s.id} className="r">{s.name.split(" ")[0]}</th>)}</tr></thead>
              <tbody>{bySource.map((r) => (
                <tr key={r.source}><td>{SOURCE_NAMES[r.source] ?? r.source}</td><td className="r num">{egp(r.profit)}</td>{shares.map((s) => <td key={s.id} className="r num">{egp((r.profit * s.partner_share) / 100)}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        </div>
        <div>
          <h2>آخر الشهور</h2>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>الشهر</th><th className="r">صافي الربح</th>{shares.map((s) => <th key={s.id} className="r">{s.name.split(" ")[0]}</th>)}</tr></thead>
              <tbody>{history.map((h) => (
                <tr key={h.month}><td>{monthName(h.month)}</td><td className="r num">{egp(h.profit)}</td>{shares.map((s) => <td key={s.id} className="r num">{egp((h.profit * s.partner_share) / 100)}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      </div>
      <p className="small muted section">النسب بتتغير من الإعدادات (للأدمنز). الصفحة دي مش ظاهرة لصاحب المصنع ولا لباقي المستخدمين.</p>
    </>
  );
}
