import { egp, dt } from "@/lib/format";
import { PAYMENT_NAMES } from "@/lib/core";

export function Receipt({ sale, items, brand }: { sale: any; items: any[]; brand: string }) {
  return (
    <div className="receipt">
      <style>{`
        .receipt { max-width: 340px; margin: 0 auto; background: #fff; border: 1px solid var(--line); padding: 22px 18px; font-size: 13px; }
        .receipt .h { text-align: center; font-family: var(--head); font-weight: 700; font-size: 24px; color: var(--olive-deep); }
        .receipt .meta { text-align: center; color: var(--muted); font-size: 12px; margin: 4px 0 14px; }
        .receipt .ln { display: flex; justify-content: space-between; gap: 8px; padding: 6px 0; border-bottom: 1px dashed var(--line); }
        .receipt .tot { display: flex; justify-content: space-between; padding: 4px 0; }
        .receipt .big { font-family: var(--head); font-size: 20px; font-weight: 400; }
        .receipt .foot { text-align: center; color: var(--muted); font-size: 11.5px; margin-top: 14px; line-height: 1.7; }
        @media print { .receipt { border: 0; max-width: 58mm; padding: 0; font-size: 10pt; } @page { size: 58mm auto; margin: 2mm; } }
      `}</style>
      <div className="h">{brand}</div>
      <div className="meta">فاتورة <span className="mono">{sale.number}</span><br />{dt(sale.created_at)}</div>
      {items.map((i) => (
        <div className="ln" key={i.code}>
          <div>{i.name} · {i.color} · {i.size}{i.exchanged ? " (اتبدلت)" : ""}<div className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>{i.code}</div></div>
          <div className="num">{egp(i.list_price)}</div>
        </div>
      ))}
      <div style={{ marginTop: 8 }}>
        <div className="tot"><span>الإجمالي</span><span className="num">{egp(sale.subtotal)}</span></div>
        {sale.discount > 0 && <div className="tot"><span>خصم</span><span className="num">− {egp(sale.discount)}</span></div>}
        {sale.credit_used > 0 && <div className="tot"><span>رصيد</span><span className="num">− {egp(sale.credit_used)}</span></div>}
        <div className="tot"><b>المدفوع ({PAYMENT_NAMES[sale.payment_method]})</b><span className="big">{egp(sale.total)}</span></div>
      </div>
      <div className="foot">الاستبدال خلال 48 ساعة بشرط وجود التيكت والكود سليم.<br />شكراً لزيارتك</div>
    </div>
  );
}
