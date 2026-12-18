import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { ORDER_STATUS, PAYMENT_NAMES } from "@/lib/core";
import { dt, egp } from "@/lib/format";
import { PageHead, Badge, Flash, STATUS_TONE } from "@/components/ui";
import { ScanSession } from "@/components/ScanSession";
import { pickPiece, returnPiece, setOrderStatus } from "../actions";

function StatusBtn({ id, to, label, danger }: { id: number; to: string; label: string; danger?: boolean }) {
  return <form action={setOrderStatus}><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value={to} /><button className={"btn " + (danger ? "danger" : "ghost")}>{label}</button></form>;
}

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const user = await requireUser("partner", "factory", "moderator");
  const id = Number((await params).id);
  const o = await one("select o.*, u.name as moderator, m.number as manifest from orders o left join users u on u.id=o.moderator_id left join manifests m on m.id=o.manifest_id where o.id=$1", [id]);
  if (!o) notFound();
  const lines = await q(`select l.*, m.name, v.color, v.size, (select count(*)::int from order_pieces where line_id=l.id) as picked
    from order_lines l join variants v on v.id=l.variant_id join models m on m.id=v.model_id where l.order_id=$1`, [id]);
  const pieces = await q(`select p.code, m.name, v.color, v.size, op.returned from order_pieces op join pieces p on p.id=op.piece_id
    join variants v on v.id=p.variant_id join models m on m.id=v.model_id where op.order_id=$1`, [id]);
  const total = o.subtotal - o.discount + o.shipping_fee;
  const canFactory = user.role !== "moderator";
  const row = (p: any) => ({ code: p.code, title: `${p.name} · ${p.color}`, sub: `مقاس ${p.size}` });
  return (
    <>
      <PageHead kicker={`أوردر أونلاين${o.is_exchange ? ` · استبدال لأوردر #${o.exchange_of}` : ""}`} title={o.number} sub={`${dt(o.created_at)} · ${o.moderator ?? ""}`}>
        <Badge tone={STATUS_TONE[o.status]}>{ORDER_STATUS[o.status]}</Badge>
      </PageHead>
      <Flash sp={await searchParams} />
      <div className="grid g2" style={{ alignItems: "start" }}>
        <div className="card stack">
          <div><div className="kicker">العميل</div><div style={{ fontWeight: 600 }}>{o.customer_name}</div><div className="mono">{o.phone}</div></div>
          <div><div className="kicker">العنوان</div><div>{o.governorate} · {o.address}</div>{o.notes && <div className="small muted">{o.notes}</div>}</div>
          <hr className="divider" style={{ margin: 0 }} />
          {lines.map((l) => (
            <div className="between small" key={l.id}><span>{l.name} · {l.color} · {l.size} × {l.qty} {l.picked < l.qty && o.status === "new" && <Badge tone="warn">اتجهز {l.picked}</Badge>}</span><span className="num">{egp(l.price * l.qty)}</span></div>
          ))}
          {o.discount > 0 && <div className="between small"><span className="muted">{o.is_exchange ? "قيمة القطعة الراجعة" : "خصم"}</span><span className="num">− {egp(o.discount)}</span></div>}
          <div className="between small"><span className="muted">شحن</span><span className="num">{egp(o.shipping_fee)}</span></div>
          <div className="between"><b>{PAYMENT_NAMES[o.payment]}</b><span className="num" style={{ fontSize: 24 }}>{egp(total)}</span></div>
          {o.manifest && <div className="small muted">كشف تسليم <span className="mono">{o.manifest}</span>{o.settlement_id ? ` · اتسوّى في تسوية #${o.settlement_id}` : " · لسه ما اتسوّاش"}</div>}
          <div className="row wrap">
            {["new", "ready"].includes(o.status) && <StatusBtn id={id} to="cancelled" label="إلغاء الأوردر" danger />}
            {o.status === "with_courier" && canFactory && <><StatusBtn id={id} to="delivered" label="اتسلّم ✓" /><StatusBtn id={id} to="refused" label="العميل رفض" danger /></>}
          </div>
        </div>
        <div>
          {o.status === "new" && canFactory && (<><h2>تجهيز بالسكان</h2><ScanSession action={pickPiece.bind(null, id)} rows={pieces.map(row)} emptyText="اعمل سكان للقطع الفعلية اللي هتتشحن" /></>)}
          {o.status === "refused" && canFactory && (<><h2>استلام المرتجع</h2><div className="note warn" style={{ marginBottom: 12 }}>القطع لازم ترجع المخزن بالسكان. لو ما رجعتش هتفضل ظاهرة إنها مع شركة الشحن.</div>
            <ScanSession action={returnPiece.bind(null, id)} rows={pieces.filter((p) => p.returned).map(row)} /></>)}
          {o.is_exchange && ["with_courier", "delivered"].includes(o.status) && canFactory && (<><h2>استلام القطعة القديمة</h2><ScanSession action={returnPiece.bind(null, id)} rows={[]} emptyText="اعمل سكان للقطعة اللي المندوب رجعها من العميل" /></>)}
          {!(o.status === "new" || o.status === "refused") && (
            <><h2>القطع</h2><div className="list">{pieces.length === 0 && <div className="empty">مفيش قطع</div>}{pieces.map((p) => <div className="item" key={p.code}><div className="t">{p.name} · {p.color} · {p.size} {p.returned && <Badge>رجعت</Badge>}</div><span className="mono">{p.code}</span></div>)}</div></>
          )}
        </div>
      </div>
    </>
  );
}
