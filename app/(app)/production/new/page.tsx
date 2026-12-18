import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { PageHead, Flash, Empty } from "@/components/ui";
import { createBatch } from "../actions";

export default async function NewBatch({ searchParams }: { searchParams: Promise<{ err?: string; kind?: string }> }) {
  await requireUser("partner", "factory");
  const sp = await searchParams;
  const variants = await q(`select v.id, v.sku, v.color, v.size, m.id as model_id, m.name, m.code
    from variants v join models m on m.id=v.model_id where m.active order by m.created_at desc, v.sku`);
  const models = [...new Map(variants.map((v) => [v.model_id, v])).values()];
  const opening = sp.kind === "opening";
  return (
    <>
      <PageHead kicker="المصنع" title={opening ? "جرد افتتاحي" : "دفعة إنتاج جديدة"} sub="اكتب عدد القطع لكل لون ومقاس. السيستم هيطلع كود فريد لكل قطعة." />
      <Flash sp={sp} />
      {models.length === 0 ? <Empty>ضيف الموديلات الأول من صفحة الموديلات.</Empty> : (
        <form action={createBatch} className="form">
          <div className="card grid g2">
            <label className="f"><span>النوع</span>
              <select className="input" name="kind" defaultValue={opening ? "opening" : "production"}>
                <option value="production">إنتاج جديد</option>
                <option value="opening">جرد افتتاحي (بضاعة موجودة)</option>
              </select>
            </label>
            <label className="f"><span>المكان</span>
              <select className="input" name="location" defaultValue="factory">
                <option value="factory">المصنع</option>
                <option value="store">الستور (للجرد الافتتاحي بس)</option>
              </select>
            </label>
          </div>
          {models.map((m) => (
            <details className="card" key={m.model_id}>
              <summary className="between" style={{ cursor: "pointer" }}><span className="t" style={{ fontWeight: 600 }}>{m.name}</span><span className="mono muted">{m.code}</span></summary>
              <div className="grid g4" style={{ marginTop: 14 }}>
                {variants.filter((v) => v.model_id === m.model_id).map((v) => (
                  <label className="f" key={v.id}><span>{v.color} · {v.size}</span><input className="input" type="number" min="0" name={`qty_${v.id}`} placeholder="0" /></label>
                ))}
              </div>
            </details>
          ))}
          <label className="f"><span>ملاحظة</span><input className="input" name="note" /></label>
          <div><button className="btn">سجّل واطلع الأكواد</button></div>
        </form>
      )}
    </>
  );
}
