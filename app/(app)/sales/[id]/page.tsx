import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { getSettings } from "@/lib/core";
import { Receipt } from "@/components/Receipt";
import { Icon } from "@/components/icons";
import { Flash, Badge } from "@/components/ui";
import { ReceiptPrint } from "@/components/NativePrint";
import { egp, dt } from "@/lib/format";
import { PAYMENT_NAMES } from "@/lib/core";
import { requestCancel } from "../actions";

export default async function SalePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string; new?: string }> }) {
  await requireUser("partner", "cashier");
  const id = Number((await params).id);
  const sale = await one("select s.*, c.phone, c.name as cname from sales s left join customers c on c.id=s.customer_id where s.id=$1", [id]);
  if (!sale) notFound();
  const items = await q(`select p.code, m.name, v.color, v.size, si.list_price, si.price, si.exchanged from sale_items si join pieces p on p.id=si.piece_id
    join variants v on v.id=p.variant_id join models m on m.id=v.model_id where si.sale_id=$1 order by si.id`, [id]);
  const s = await getSettings();
  const sp = await searchParams;
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const link = `${base}/r/${sale.public_key}`;
  const wa = sale.phone
    ? `https://wa.me/2${sale.phone.replace(/^\+?2?/, "")}?text=${encodeURIComponent(`أهلاً ${sale.cname || ""}، شكراً لشرائك من ${s.brand.name}.\nفاتورتك: ${link}`)}`
    : null;
  return (
    <div className="stack">
      {sp.new && <div className="alert ok no-print">الفاتورة اتسجلت ✓</div>}
      <Flash sp={sp} />
      {sale.status === "cancelled" && <div className="alert bad">الفاتورة دي ملغية</div>}
      <div className="row wrap no-print" style={{ justifyContent: "center" }}>
        <ReceiptPrint data={{
          brand: s.brand.name, number: sale.number, date: dt(sale.created_at), link,
          lines: items.map((i) => ({ name: `${i.name} · ${i.color} · ${i.size}${i.exchanged ? " (اتبدلت)" : ""}`, code: i.code, price: egp(i.list_price) })),
          totals: [
            { label: "الإجمالي", value: egp(sale.subtotal) },
            ...(sale.discount > 0 ? [{ label: "خصم", value: `− ${egp(sale.discount)}` }] : []),
            ...(sale.credit_used > 0 ? [{ label: "رصيد", value: `− ${egp(sale.credit_used)}` }] : []),
            { label: `المدفوع (${PAYMENT_NAMES[sale.payment_method]})`, value: egp(sale.total), big: true },
          ],
          footer: [`الاستبدال خلال ${s.exchange_hours ?? 48} ساعة بشرط وجود التيكت والكود سليم.`, "شكراً لزيارتك"],
        }} />
        {wa && <a className="btn ghost" href={wa} target="_blank" rel="noreferrer"><Icon name="whatsapp" />ابعتها واتساب</a>}
        <a className="btn ghost" href={`/r/${sale.public_key}`} target="_blank">لينك الفاتورة</a>
        <a className="btn ghost" href="/pos"><Icon name="plus" />فاتورة جديدة</a>
      </div>
      <Receipt sale={sale} items={items} brand={s.brand.name} />
      {sale.status === "done" && (
        <details className="card no-print" style={{ maxWidth: 420, margin: "12px auto 0" }}>
          <summary className="small muted" style={{ cursor: "pointer" }}>طلب إلغاء الفاتورة (محتاج موافقة)</summary>
          <form action={requestCancel} className="form" style={{ marginTop: 12 }}>
            <input type="hidden" name="id" value={id} />
            <input className="input" name="reason" placeholder="السبب" required />
            <button className="btn danger">ابعت طلب الإلغاء</button>
          </form>
        </details>
      )}
      {sale.approval_id && <p className="small muted" style={{ textAlign: "center" }}><Badge tone="warn">خصم بموافقة #{sale.approval_id}</Badge></p>}
    </div>
  );
}
