import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/core";
import { PageHead, Flash } from "@/components/ui";
import { createModel } from "../actions";

export default async function NewModel({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await requireUser("partner");
  const s = await getSettings();
  return (
    <>
      <PageHead kicker="الموديلات" title="موديل جديد" sub="الألوان والمقاسات بتتعمل منها كل التركيبات أوتوماتيك، وكل تركيبة بتاخد SKU" />
      <Flash sp={await searchParams} />
      <form action={createModel} className="form card">
        <div className="grid g2">
          <label className="f"><span>كود الموديل (إنجليزي)</span><input className="input mono" name="code" placeholder="DR012" required /></label>
          <label className="f"><span>اسم الموديل</span><input className="input" name="name" placeholder="فستان كتان طويل" required /></label>
        </div>
        <div className="grid g2">
          <label className="f"><span>النوع</span><input className="input" name="category" placeholder="فساتين" /></label>
          <label className="f"><span>سعر المصنع (أساس الربح)</span><input className="input" name="factory_price" type="number" step="0.01" min="1" required /></label>
        </div>
        <label className="f"><span>الألوان (افصل بينهم بفاصلة)</span><input className="input" name="colors" placeholder="زيتي، أسود، بيج" required /></label>
        <label className="f"><span>المقاسات</span><input className="input" name="sizes" placeholder="S, M, L, XL" required /></label>
        <hr className="divider" />
        <p className="sub small">أسعار البيع: لو سبتها فاضية بتتحسب أوتوماتيك من سعر المصنع (ستور +{s.markup.store}% · أونلاين +{s.markup.online}% · جملة +{s.markup.wholesale}%).</p>
        <div className="grid g3">
          <label className="f"><span>سعر الستور</span><input className="input" name="price_store" type="number" step="0.01" /></label>
          <label className="f"><span>سعر الأونلاين</span><input className="input" name="price_online" type="number" step="0.01" /></label>
          <label className="f"><span>سعر الجملة الأساسي</span><input className="input" name="price_wholesale" type="number" step="0.01" /></label>
        </div>
        <label className="f"><span>ملاحظات</span><textarea className="input" name="notes" /></label>
        <div><button className="btn">حفظ الموديل</button></div>
      </form>
    </>
  );
}
