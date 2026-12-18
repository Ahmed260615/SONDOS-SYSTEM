"use client";
import { useState } from "react";
import { GOVERNORATES } from "@/lib/places";

type V = { id: number; label: string; price: number; available: number };
const fmt = (n: number) => n.toLocaleString("en-US");

export function OrderForm({ variants, action, defaultCost }: { variants: V[]; action: (fd: FormData) => void; defaultCost: number }) {
  const [lines, setLines] = useState<{ variant: number; qty: number }[]>([]);
  const [pick, setPick] = useState("");
  const [fee, setFee] = useState("60");
  const sub = lines.reduce((s, l) => s + (variants.find((v) => v.id === l.variant)?.price ?? 0) * l.qty, 0);
  return (
    <form action={action} className="grid g2" style={{ alignItems: "start" }}>
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <div className="card form">
        <h2>العميل</h2>
        <div className="grid g2">
          <label className="f"><span>الاسم</span><input className="input" name="customer_name" required /></label>
          <label className="f"><span>الموبايل</span><input className="input" name="phone" dir="ltr" inputMode="tel" required /></label>
        </div>
        <label className="f"><span>المحافظة</span><select className="input" name="governorate" required defaultValue="">{<option value="" disabled>اختار</option>}{GOVERNORATES.map((g) => <option key={g}>{g}</option>)}</select></label>
        <label className="f"><span>العنوان بالتفصيل</span><textarea className="input" name="address" required /></label>
        <label className="f"><span>ملاحظات</span><input className="input" name="notes" placeholder="مثلاً: يتصل قبل ما يوصل" /></label>
        <div className="grid g2">
          <label className="f"><span>الدفع</span><select className="input" name="payment"><option value="cod">كاش عند الاستلام</option><option value="prepaid">مدفوع مقدماً (إنستاباي / فودافون / فيزا)</option></select></label>
          <label className="f"><span>كود خصم (لو في)</span><input className="input mono" name="discount_code" /></label>
        </div>
        <details>
          <summary className="small muted" style={{ cursor: "pointer" }}>أوردر استبدال؟</summary>
          <label className="f" style={{ marginTop: 8 }}><span>رقم الأوردر الأصلي (الرقم بس)</span><input className="input" name="exchange_of" type="number" /></label>
        </details>
      </div>
      <div className="card form">
        <h2>القطع</h2>
        <div className="row">
          <select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">اختار موديل · لون · مقاس</option>
            {variants.map((v) => <option key={v.id} value={v.id} disabled={v.available <= 0}>{v.label} · {fmt(v.price)} ج.م · متاح {v.available}</option>)}
          </select>
          <button type="button" className="btn ghost" disabled={!pick} onClick={() => {
            const id = Number(pick);
            setLines((ls) => ls.some((l) => l.variant === id) ? ls.map((l) => l.variant === id ? { ...l, qty: l.qty + 1 } : l) : [...ls, { variant: id, qty: 1 }]);
            setPick("");
          }}>إضافة</button>
        </div>
        <div className="list">
          {lines.length === 0 && <div className="empty">لسه مفيش قطع</div>}
          {lines.map((l) => {
            const v = variants.find((x) => x.id === l.variant)!;
            return (
              <div className="item" key={l.variant}>
                <div><div className="t">{v.label}</div><div className="s">{fmt(v.price)} ج.م · متاح {v.available}</div></div>
                <div className="row">
                  <input className="input" style={{ width: 70 }} type="number" min={1} value={l.qty} onChange={(e) => setLines((ls) => ls.map((x) => x.variant === l.variant ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x))} />
                  <button type="button" className="btn ghost sm" onClick={() => setLines((ls) => ls.filter((x) => x.variant !== l.variant))}>×</button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="grid g2">
          <label className="f"><span>مصاريف الشحن (على العميل)</span><input className="input" name="shipping_fee" type="number" value={fee} onChange={(e) => setFee(e.target.value)} /></label>
          <label className="f"><span>تكلفة شركة الشحن علينا</span><input className="input" name="courier_cost" type="number" defaultValue={defaultCost} /></label>
        </div>
        <div className="between"><span className="muted">الإجمالي على العميل (قبل الخصم)</span><span className="num" style={{ fontSize: 24 }}>{fmt(sub + Number(fee || 0))}</span></div>
        <button className="btn block" disabled={!lines.length}>سجّل الأوردر</button>
      </div>
    </form>
  );
}
