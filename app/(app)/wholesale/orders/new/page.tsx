import { requireUser } from "@/lib/auth";
import { q, one } from "@/lib/db";
import { egp } from "@/lib/format";
import { PageHead, Flash, Empty } from "@/components/ui";
import { createWholesale } from "../../actions";

export default async function NewWholesale({ searchParams }: { searchParams: Promise<{ err?: string; merchant?: string }> }) {
  await requireUser("partner", "factory");
  const sp = await searchParams;
  const merchant = await one("select * from merchants where id=$1", [Number(sp.merchant)]);
  const models = await q(`select m.id, m.name, m.code, m.factory_price, pr.price,
      (select count(*)::int from pieces p join variants v on v.id=p.variant_id join locations l on l.id=p.location_id where v.model_id=m.id and p.status='in_stock' and l.code='factory') as available
    from models m join prices pr on pr.model_id=m.id and pr.channel='wholesale' where m.active order by m.name`);
  if (!merchant) return <Empty>اختار التاجر من صفحة الجملة الأول</Empty>;
  return (
    <>
      <PageHead kicker="عرض سعر جملة" title={merchant.name} sub="السعر لكل موديل ممكن يختلف حسب التاجر والكمية. مينفعش يبقى أقل من سعر المصنع." />
      <Flash sp={sp} />
      <form action={createWholesale} className="form">
        <input type="hidden" name="merchant_id" value={merchant.id} />
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>الموديل</th><th className="r">متاح بالمصنع</th><th className="r">سعر المصنع</th><th>الكمية</th><th>سعر القطعة للتاجر</th></tr></thead>
            <tbody>{models.map((m) => (
              <tr key={m.id}>
                <td>{m.name} <span className="mono muted">{m.code}</span></td>
                <td className="r num">{m.available}</td>
                <td className="r num">{egp(m.factory_price)}</td>
                <td><input className="input" style={{ width: 90 }} type="number" min="0" max={m.available} name={`qty_${m.id}`} placeholder="0" /></td>
                <td><input className="input" style={{ width: 120 }} type="number" step="0.01" min={m.factory_price} name={`price_${m.id}`} defaultValue={m.price} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="grid g2">
          <label className="f"><span>آخر معاد للدفع (للآجل)</span><input className="input" type="date" name="due_date" /></label>
          <label className="f"><span>ملاحظات (شروط الدفع مثلاً)</span><input className="input" name="notes" placeholder="نص مقدم والباقي خلال 30 يوم" /></label>
        </div>
        <div><button className="btn">ابعت عرض السعر للموافقة</button></div>
      </form>
    </>
  );
}
