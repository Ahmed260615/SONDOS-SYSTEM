import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { PageHead, Flash, Money, Badge } from "@/components/ui";
import { addVariants, requestFactoryPrice, updatePrices } from "../actions";

export default async function ModelPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const user = await requireUser("partner", "factory");
  const id = Number((await params).id);
  const m = await one("select * from models where id=$1", [id]);
  if (!m) notFound();
  const prices = Object.fromEntries((await q("select channel, price from prices where model_id=$1", [id])).map((p) => [p.channel, p.price]));
  const variants = await q(`select v.*,
      (select count(*)::int from pieces where variant_id=v.id and status='in_stock' and location_id=(select id from locations where code='factory')) as factory,
      (select count(*)::int from pieces where variant_id=v.id and status='in_stock' and location_id=(select id from locations where code='store')) as store,
      (select count(*)::int from pieces where variant_id=v.id and status='sold') as sold
    from variants v where model_id=$1 order by v.sku`, [id]);
  const pending = await one("select title from approvals where kind='factory_price' and status='pending' and (payload->>'model_id')::int=$1", [id]);
  const partner = user.role === "partner";
  return (
    <>
      <PageHead kicker={`موديل · ${m.code}`} title={m.name} sub={m.category ?? undefined} />
      <Flash sp={await searchParams} />
      <div className="grid g4">
        <div className="card stat"><div className="label">سعر المصنع</div><div className="value"><Money v={m.factory_price} /><small>ج.م</small></div></div>
        <div className="card stat"><div className="label">ستور</div><div className="value"><Money v={prices.store} /></div><div className="hint">ربح القطعة <Money v={prices.store - m.factory_price} /></div></div>
        <div className="card stat"><div className="label">أونلاين</div><div className="value"><Money v={prices.online} /></div><div className="hint">ربح القطعة <Money v={prices.online - m.factory_price} /></div></div>
        <div className="card stat"><div className="label">جملة أساسي</div><div className="value"><Money v={prices.wholesale} /></div><div className="hint">ربح القطعة <Money v={prices.wholesale - m.factory_price} /></div></div>
      </div>

      <div className="section">
        <h2>الألوان والمقاسات</h2>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>SKU</th><th>اللون</th><th>المقاس</th><th className="r">المصنع</th><th className="r">الستور</th><th className="r">اتباع</th></tr></thead>
            <tbody>
              {variants.map((v) => (
                <tr key={v.id}><td className="mono">{v.sku}</td><td>{v.color}</td><td>{v.size}</td><td className="r num">{v.factory}</td><td className="r num">{v.store}</td><td className="r num">{v.sold}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {partner && (
        <div className="section grid g2" style={{ alignItems: "start" }}>
          <form action={updatePrices} className="card form">
            <h2>أسعار البيع والبيانات</h2>
            <input type="hidden" name="id" value={id} />
            <label className="f"><span>الاسم</span><input className="input" name="name" defaultValue={m.name} /></label>
            <label className="f"><span>النوع</span><input className="input" name="category" defaultValue={m.category ?? ""} /></label>
            <div className="grid g3">
              <label className="f"><span>ستور</span><input className="input" name="price_store" type="number" step="0.01" defaultValue={prices.store} /></label>
              <label className="f"><span>أونلاين</span><input className="input" name="price_online" type="number" step="0.01" defaultValue={prices.online} /></label>
              <label className="f"><span>جملة</span><input className="input" name="price_wholesale" type="number" step="0.01" defaultValue={prices.wholesale} /></label>
            </div>
            <label className="row small"><input type="checkbox" name="active" defaultChecked={m.active} /> الموديل شغال</label>
            <div><button className="btn">حفظ</button></div>
          </form>
          <div className="stack">
            <form action={requestFactoryPrice} className="card form">
              <h2>تغيير سعر المصنع</h2>
              <p className="sub small">محتاج موافقة التلاتة شركاء. السعر الجديد يسري على القطع اللي هتتعمل بعد الموافقة بس، والقديمة بتفضل بسعرها.</p>
              {pending ? <Badge tone="warn">مستني موافقة: {pending.title}</Badge> : (
                <>
                  <input type="hidden" name="id" value={id} />
                  <label className="f"><span>السعر الجديد</span><input className="input" name="factory_price" type="number" step="0.01" required /></label>
                  <div><button className="btn ghost">ابعت طلب الموافقة</button></div>
                </>
              )}
            </form>
            <form action={addVariants} className="card form">
              <h2>إضافة ألوان أو مقاسات</h2>
              <input type="hidden" name="id" value={id} />
              <div className="grid g2">
                <label className="f"><span>ألوان جديدة</span><input className="input" name="colors" placeholder="كحلي" /></label>
                <label className="f"><span>مقاسات جديدة</span><input className="input" name="sizes" placeholder="XXL" /></label>
              </div>
              <div><button className="btn ghost">إضافة</button></div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
