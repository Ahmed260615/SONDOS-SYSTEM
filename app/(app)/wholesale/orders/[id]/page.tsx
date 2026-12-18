import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { egp, day, dt } from "@/lib/format";
import { PageHead, Badge, Flash, Stat, STATUS_TONE } from "@/components/ui";
import { ScanSession } from "@/components/ScanSession";
import { addPayment, deliverWholesale, dispatchPiece } from "../../actions";

const WS: Record<string, string> = { pending_approval: "مستني موافقة الشريك", approved: "موافق عليه · جهّز بالسكان", rejected: "مرفوض", delivered: "اتسلّم" };
const METHODS = <><option value="cash">كاش</option><option value="instapay">إنستاباي</option><option value="vodafone">فودافون كاش</option><option value="bank">تحويل بنكي</option></>;

export default async function WholesaleOrder({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  await requireUser("partner", "factory");
  const id = Number((await params).id);
  const o = await one("select o.*, m.name as merchant, m.id as mid from wholesale_orders o join merchants m on m.id=o.merchant_id where o.id=$1", [id]);
  if (!o) notFound();
  const lines = await q(`select l.*, m.name, m.code, (select count(*)::int from wholesale_pieces wp join pieces p on p.id=wp.piece_id join variants v on v.id=p.variant_id where wp.order_id=l.order_id and v.model_id=l.model_id) as picked
    from wholesale_lines l join models m on m.id=l.model_id where l.order_id=$1`, [id]);
  const pieces = await q(`select p.code, m.name, v.color, v.size from wholesale_pieces wp join pieces p on p.id=wp.piece_id join variants v on v.id=p.variant_id join models m on m.id=v.model_id where wp.order_id=$1`, [id]);
  const pays = await q("select * from wholesale_payments where order_id=$1 order by id", [id]);
  const paid = pays.reduce((s, p) => s + p.amount, 0);
  const left = o.total - paid;
  const profit = o.total - o.factory_cost;
  return (
    <>
      <PageHead kicker={`جملة · ${o.merchant}`} title={o.number} sub={`${dt(o.created_at)}${o.due_date ? ` · الاستحقاق ${day(o.due_date)}` : ""}`}>
        <Badge tone={STATUS_TONE[o.status]}>{WS[o.status]}</Badge>
      </PageHead>
      <Flash sp={await searchParams} />
      <div className="grid g4">
        <Stat label="الإجمالي" value={egp(o.total)} unit="ج.م" />
        <Stat label="ربح الأوردر" value={egp(profit)} unit="ج.م" hint="بيتوزع على الشركاء مع كل دفعة بالنسبة" />
        <Stat label="اتدفع" value={egp(paid)} unit="ج.م" hint={o.total ? `${Math.round((paid / o.total) * 100)}% من الربح اتوزع` : undefined} />
        <Stat label="الباقي" value={egp(left)} unit="ج.م" />
      </div>
      <div className="section table-wrap">
        <table className="t">
          <thead><tr><th>الموديل</th><th className="r">الكمية</th><th className="r">السعر</th><th className="r">اتجهز</th></tr></thead>
          <tbody>{lines.map((l) => <tr key={l.id}><td>{l.name} <span className="mono muted">{l.code}</span></td><td className="r num">{l.qty}</td><td className="r num">{egp(l.price)}</td><td className="r">{l.picked >= l.qty ? <Badge tone="ok">{l.picked}</Badge> : <Badge tone="warn">{l.picked}</Badge>}</td></tr>)}</tbody>
        </table>
      </div>
      {o.notes && <p className="note section">{o.notes}</p>}
      {o.status === "approved" && (
        <div className="section grid g2" style={{ alignItems: "start" }}>
          <ScanSession action={dispatchPiece.bind(null, id)} rows={pieces.map((p) => ({ code: p.code, title: `${p.name} · ${p.color}`, sub: `مقاس ${p.size}` }))} emptyText="اعمل سكان لكل قطعة خارجة للتاجر" />
          <form action={deliverWholesale} className="card form">
            <h2>تسليم للتاجر</h2>
            <input type="hidden" name="id" value={id} />
            <label className="f"><span>المقدم اللي اتدفع عند التسليم</span><input className="input" type="number" step="0.01" name="deposit" placeholder="0" /></label>
            <label className="f"><span>طريقة الدفع</span><select className="input" name="method">{METHODS}</select></label>
            <button className="btn block" disabled={!pieces.length}>سلّم {pieces.length} قطعة</button>
          </form>
        </div>
      )}
      {o.status === "delivered" && (
        <div className="section grid g2" style={{ alignItems: "start" }}>
          <div><h2>الدفعات</h2><div className="list">
            {pays.length === 0 && <div className="empty">لسه مفيش دفعات</div>}
            {pays.map((p) => <div className="item" key={p.id}><div><div className="t">{dt(p.created_at)}</div><div className="s">{p.note ?? ""}</div></div><span className="num">{egp(p.amount)}</span></div>)}
          </div></div>
          {left > 0.01 && (
            <form action={addPayment} className="card form">
              <h2>تسجيل دفعة</h2>
              <input type="hidden" name="id" value={id} />
              <label className="f"><span>المبلغ</span><input className="input" type="number" step="0.01" name="amount" max={left} required /></label>
              <label className="f"><span>الطريقة</span><select className="input" name="method">{METHODS}</select></label>
              <label className="f"><span>ملاحظة</span><input className="input" name="note" /></label>
              <button className="btn">سجّل</button>
            </form>
          )}
        </div>
      )}
    </>
  );
}
