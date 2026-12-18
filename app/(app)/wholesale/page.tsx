import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { egp, day } from "@/lib/format";
import { PageHead, Badge, Empty, Flash, Stat, STATUS_TONE } from "@/components/ui";
import { addMerchant } from "./actions";

const WS: Record<string, string> = { pending_approval: "مستني موافقة", approved: "موافق عليه · بيتجهز", rejected: "مرفوض", delivered: "اتسلّم" };

export default async function Wholesale({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const user = await requireUser("partner", "factory");
  const merchants = await q(`select m.*,
      coalesce((select sum(o.total - (select coalesce(sum(amount),0) from wholesale_payments where order_id=o.id)) from wholesale_orders o where o.merchant_id=m.id and o.status='delivered'),0) as owed,
      coalesce((select sum(o.total - (select coalesce(sum(amount),0) from wholesale_payments where order_id=o.id)) from wholesale_orders o where o.merchant_id=m.id and o.status='delivered' and o.due_date < current_date),0) as overdue
    from merchants m order by m.name`);
  const orders = await q(`select o.*, m.name as merchant, (select coalesce(sum(amount),0) from wholesale_payments where order_id=o.id) as paid,
      (select coalesce(sum(qty),0)::int from wholesale_lines where order_id=o.id) as n
    from wholesale_orders o join merchants m on m.id=o.merchant_id order by o.id desc limit 50`);
  const owed = merchants.reduce((s, m) => s + m.owed, 0);
  const overdue = merchants.reduce((s, m) => s + m.overdue, 0);
  return (
    <>
      <PageHead kicker="الجملة" title="التجار وأوردرات الجملة" sub="عرض سعر لكل تاجر، موافقة الشريك، تسليم بالسكان، ودفعات بتواريخ استحقاق" />
      <Flash sp={await searchParams} />
      <div className="grid g3">
        <Stat label="فلوس عند التجار" value={egp(owed)} unit="ج.م" />
        <Stat label="متأخر عن معاده" value={egp(overdue)} unit="ج.م" hint={overdue ? "التاجر المتأخر مايتعملوش أوردر جديد إلا بموافقة" : undefined} />
        <Stat label="تجار" value={merchants.length} />
      </div>
      <div className="section grid g2" style={{ alignItems: "start" }}>
        <div>
          <h2>التجار</h2>
          <div className="list">
            {merchants.length === 0 && <Empty>ضيف أول تاجر</Empty>}
            {merchants.map((m) => (
              <Link className="item" key={m.id} href={`/wholesale/merchants/${m.id}`}>
                <div><div className="t">{m.name}</div><div className="s">{m.city ?? ""} {m.credit_limit ? `· حد ائتمان ${egp(m.credit_limit)}` : ""}</div></div>
                <div className="end"><span className="num">{egp(m.owed)}</span>{m.overdue > 0 && <div><Badge tone="bad">متأخر {egp(m.overdue)}</Badge></div>}</div>
              </Link>
            ))}
          </div>
          {user.role === "partner" && (
            <details className="card" style={{ marginTop: 12 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>تاجر جديد</summary>
              <form action={addMerchant} className="form" style={{ marginTop: 12 }}>
                <div className="grid g2">
                  <label className="f"><span>الاسم</span><input className="input" name="name" required /></label>
                  <label className="f"><span>الموبايل</span><input className="input" name="phone" dir="ltr" /></label>
                  <label className="f"><span>المدينة</span><input className="input" name="city" /></label>
                  <label className="f"><span>حد الائتمان (أقصى آجل)</span><input className="input" name="credit_limit" type="number" /></label>
                </div>
                <div><button className="btn">إضافة</button></div>
              </form>
            </details>
          )}
        </div>
        <div>
          <h2>آخر الأوردرات</h2>
          <div className="list">
            {orders.length === 0 && <Empty>مفيش أوردرات جملة لسه</Empty>}
            {orders.map((o) => (
              <Link className="item" key={o.id} href={`/wholesale/orders/${o.id}`}>
                <div><div className="t"><span className="mono">{o.number}</span> · {o.merchant}</div><div className="s">{o.n} قطعة{o.due_date ? ` · استحقاق ${day(o.due_date)}` : ""}</div></div>
                <div className="end"><span className="num">{egp(o.total)}</span><div><Badge tone={STATUS_TONE[o.status]}>{WS[o.status]}</Badge></div></div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
