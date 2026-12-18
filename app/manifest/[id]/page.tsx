import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { getSettings, PAYMENT_NAMES } from "@/lib/core";
import { dt, egp } from "@/lib/format";
import { PrintButton } from "@/app/labels/[id]/print";

export default async function Manifest({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("partner", "factory");
  const id = Number((await params).id);
  const m = await one("select m.*, u.name as by from manifests m left join users u on u.id=m.created_by where m.id=$1", [id]);
  if (!m) notFound();
  const orders = await q("select o.*, (select count(*)::int from order_pieces where order_id=o.id) as n from orders o where manifest_id=$1 order by id", [id]);
  const s = await getSettings();
  const cod = orders.filter((o) => o.payment === "cod").reduce((t, o) => t + o.subtotal - o.discount + o.shipping_fee, 0);
  return (
    <main className="content" style={{ background: "#fff", maxWidth: 820 }}>
      <div className="no-print" style={{ marginBottom: 16 }}><PrintButton /></div>
      <div className="between"><div className="brand" style={{ fontSize: 26 }}>{s.brand.name}</div><div className="mono">{m.number}</div></div>
      <h1>كشف تسليم شحنات</h1>
      <p className="sub">{m.courier} · {dt(m.created_at)} · سلّمه: {m.by}</p>
      <table className="t section">
        <thead><tr><th>#</th><th>الأوردر</th><th>العميل</th><th>الموبايل</th><th>المحافظة</th><th className="r">قطع</th><th>الدفع</th><th className="r">المطلوب تحصيله</th></tr></thead>
        <tbody>{orders.map((o, i) => (
          <tr key={o.id}><td>{i + 1}</td><td className="mono">{o.number}</td><td>{o.customer_name}</td><td className="mono">{o.phone}</td><td>{o.governorate}</td><td className="r">{o.n}</td><td>{PAYMENT_NAMES[o.payment]}</td><td className="r num">{egp(o.payment === "cod" ? o.subtotal - o.discount + o.shipping_fee : 0)}</td></tr>
        ))}</tbody>
      </table>
      <div className="between section"><b>{orders.length} شحنة · إجمالي التحصيل</b><span className="num" style={{ fontSize: 26 }}>{egp(cod)} ج.م</span></div>
      <div className="grid g2 section" style={{ marginTop: 48 }}>
        <div>توقيع المندوب: ____________________</div><div>توقيع المصنع: ____________________</div>
      </div>
    </main>
  );
}
