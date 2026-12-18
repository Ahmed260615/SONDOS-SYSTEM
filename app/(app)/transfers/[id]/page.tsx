import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { STATUS_NAMES } from "@/lib/core";
import { dt } from "@/lib/format";
import { TRANSFER_STATUS } from "@/lib/transfers";
import { PageHead, Badge, Flash, Stat } from "@/components/ui";
import { ScanSession } from "@/components/ScanSession";
import { addToTransfer, cancelTransfer, closeReceiving, receivePiece, removeFromTransfer, sendTransfer } from "../actions";

export default async function TransferPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const user = await requireUser("partner", "factory", "cashier");
  const id = Number((await params).id);
  const t = await one(`select t.*, f.code as fcode, f.name as fname, tl.code as tcode, tl.name as tname,
      u.name as by, s.name as sby, r.name as rby from transfers t
    join locations f on f.id=t.from_location join locations tl on tl.id=t.to_location
    left join users u on u.id=t.created_by left join users s on s.id=t.sent_by left join users r on r.id=t.received_by where t.id=$1`, [id]);
  if (!t) notFound();
  const items = await q(`select p.code, p.status, m.name, v.color, v.size, ti.received from transfer_items ti join pieces p on p.id=ti.piece_id
    join variants v on v.id=p.variant_id join models m on m.id=v.model_id where ti.transfer_id=$1 order by p.code`, [id]);
  const shortage = await one(`select status from approvals where kind='transfer_shortage' and (payload->>'transfer_id')::int=$1 order by id desc limit 1`, [id]);
  const got = items.filter((i) => i.received);
  const missing = items.filter((i) => !i.received);
  const row = (i: any) => ({ code: i.code, title: `${i.name} · ${i.color}`, sub: `مقاس ${i.size}` });

  const side = user.role === "factory" ? "factory" : user.role === "cashier" ? "store" : null;
  const sender = side === t.fcode;
  const receiver = side === t.tcode && t.sent_by !== user.id;
  const isReturn = t.fcode === "store";

  const steps = [
    { label: "اتجهز", who: t.by, at: t.created_at, done: true },
    { label: `خرج من ${t.fname}`, who: t.sby, at: t.sent_at, done: !!t.sent_at },
    { label: `وصل ${t.tname}`, who: t.rby, at: t.received_at, done: !!t.received_at },
  ];

  return (
    <>
      <PageHead kicker={isReturn ? "مرتجع للمصنع" : "تحويل للستور"} title={`${t.fname} ← ${t.tname} · #${id}`}>
        <Badge tone={TRANSFER_STATUS[t.status][1]}>{TRANSFER_STATUS[t.status][0]}</Badge>
      </PageHead>
      <Flash sp={await searchParams} />

      {t.status !== "cancelled" && (
        <ol className="steps">
          {steps.map((s, i) => (
            <li key={i} className={s.done ? "done" : ""}>
              <b>{s.label}</b>
              <span>{s.done ? `${s.who ?? ""} · ${dt(s.at)}` : "لسه"}</span>
            </li>
          ))}
        </ol>
      )}
      {t.reason && <div className="note" style={{ marginBottom: 14 }}>سبب المرتجع: <b>{t.reason}</b>{t.note ? ` · ${t.note}` : ""}</div>}

      {/* ---------- preparing ---------- */}
      {t.status === "draft" && sender && (
        <div className="grid g2" style={{ alignItems: "start" }}>
          <ScanSession action={addToTransfer.bind(null, id)} onRemove={removeFromTransfer.bind(null, id)} rows={items.map(row)}
            title="في التحويل" emptyText="اعمل سكان لكل قطعة خارجة. لو سكان غلط، دوس × جنبها." />
          <div className="card stack">
            <Stat label="قطع في التحويل" value={items.length} />
            <form action={sendTransfer}><input type="hidden" name="id" value={id} /><button className="btn block" disabled={!items.length}>خرّج التحويل ({items.length})</button></form>
            <form action={cancelTransfer}><input type="hidden" name="id" value={id} /><button className="btn ghost block">الغي التحويل ورجّع القطع</button></form>
          </div>
        </div>
      )}
      {t.status === "draft" && !sender && (
        <div className="card stack">
          <p style={{ margin: 0 }}>لسه بيتجهز في {t.fname}: {items.length} قطعة لحد دلوقتي.</p>
          {user.role === "partner" && <form action={cancelTransfer}><input type="hidden" name="id" value={id} /><button className="btn ghost">الغي التحويل ورجّع القطع</button></form>}
        </div>
      )}

      {/* ---------- on the road ---------- */}
      {t.status === "in_transit" && receiver && (
        <div className="grid g2" style={{ alignItems: "start" }}>
          <ScanSession action={receivePiece.bind(null, id)} rows={got.map(row)} title="وصل" emptyText="اعمل سكان لكل قطعة وصلت" />
          <div className="stack">
            <div className="grid g2"><Stat label="خرج" value={items.length} /><Stat label="وصل" value={got.length} /></div>
            <form action={closeReceiving} className="card form">
              <input type="hidden" name="id" value={id} />
              {missing.length > 0 && (
                <>
                  <div className="note warn" style={{ margin: 0 }}>لسه {missing.length} قطعة ما اتعملهاش سكان.</div>
                  <label className="f"><span>إيه اللي حصل؟ (لازم لو هتقفل بعجز)</span><input className="input" name="note" placeholder="مثلاً: الشنطة وصلت ناقصة" /></label>
                </>
              )}
              <button className="btn block">{missing.length ? `اقفل الاستلام بعجز ${missing.length}` : "اقفل الاستلام"}</button>
            </form>
          </div>
        </div>
      )}
      {t.status === "in_transit" && !receiver && (
        <>
          <div className="note warn">في الطريق: {items.length} قطعة مستنية {t.tname} يستلمها بالسكان.</div>
          <div className="section list">{items.map((i) => <div className="item" key={i.code}><div className="t">{i.name} · {i.color} · {i.size}</div><span className="mono">{i.code}</span></div>)}</div>
        </>
      )}

      {/* ---------- arrived ---------- */}
      {(t.status === "received" || t.status === "received_with_diff") && (
        <>
          <div className="grid g3">
            <Stat label="خرج" value={items.length} />
            <Stat label="وصل" value={got.length} />
            <Stat label="ناقص" value={missing.length} hint={missing.length ? undefined : "مفيش فرق"} />
          </div>
          {t.receive_note && <div className="note" style={{ marginTop: 12 }}>ملاحظة الاستلام: {t.receive_note}</div>}
          {missing.length > 0 && (
            <div className="section">
              <h2>القطع الناقصة <Badge tone="bad">{missing.length}</Badge></h2>
              <p className="small muted">
                {shortage?.status === "pending" ? "مستني المسؤول يقرر. لو قطعة اتلقت قبل كده، اعمل لها سكان تحت وهتدخل المخزن عادي."
                  : shortage?.status === "used" ? "المسؤول اعتمدها مفقودة." : shortage?.status === "rejected" ? "المسؤول رفض تسجيلها مفقودة: لازم تتدوّر عليها." : ""}
              </p>
              <div className="list">{missing.map((i) => (
                <div className="item" key={i.code}>
                  <div className="t">{i.name} · {i.color} · {i.size}</div>
                  <div className="row"><span className="mono">{i.code}</span>{i.status === "lost" && <Badge tone="bad">{STATUS_NAMES.lost}</Badge>}</div>
                </div>
              ))}</div>
              {receiver && missing.some((i) => i.status === "in_transit") && (
                <div className="section"><ScanSession action={receivePiece.bind(null, id)} rows={[]} title="لقيت قطعة ناقصة؟" emptyText="اعمل لها سكان" compact /></div>
              )}
            </div>
          )}
        </>
      )}
      {t.status === "cancelled" && <div className="note">التحويل ده اتلغى قبل ما يخرج، والقطع رجعت مكانها.</div>}
    </>
  );
}
