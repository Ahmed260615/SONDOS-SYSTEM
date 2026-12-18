import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { dt } from "@/lib/format";
import { PageHead, Badge, Flash, Stat } from "@/components/ui";
import { ScanSession } from "@/components/ScanSession";
import { addToTransfer, closeReceiving, receivePiece, sendTransfer } from "../actions";

export default async function TransferPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  await requireUser("partner", "factory", "cashier");
  const id = Number((await params).id);
  const t = await one(`select t.*, f.name as fname, tl.name as tname, u.name as by, r.name as rby from transfers t
    join locations f on f.id=t.from_location join locations tl on tl.id=t.to_location
    left join users u on u.id=t.created_by left join users r on r.id=t.received_by where t.id=$1`, [id]);
  if (!t) notFound();
  const items = await q(`select p.code, m.name, v.color, v.size, ti.received from transfer_items ti join pieces p on p.id=ti.piece_id
    join variants v on v.id=p.variant_id join models m on m.id=v.model_id where ti.transfer_id=$1 order by p.code`, [id]);
  const got = items.filter((i) => i.received);
  const missing = items.filter((i) => !i.received);
  const row = (i: any) => ({ code: i.code, title: `${i.name} · ${i.color}`, sub: `مقاس ${i.size}` });
  return (
    <>
      <PageHead kicker={`${t.fname} ← ${t.tname}`} title={`تحويل #${id}`} sub={`${dt(t.created_at)} · ${t.by ?? ""}${t.rby ? ` · استلم: ${t.rby}` : ""}`} />
      <Flash sp={await searchParams} />
      {t.status === "draft" && (
        <div className="grid g2" style={{ alignItems: "start" }}>
          <ScanSession action={addToTransfer.bind(null, id)} rows={items.map(row)} emptyText="اعمل سكان لكل قطعة خارجة" />
          <div className="card stack">
            <Stat label="قطع في التحويل" value={items.length} />
            <p className="sub small">لما تخلّص، دوس "خرج التحويل". القطع هتفضل "في الطريق" لحد ما {t.tname} يستلمها بالسكان.</p>
            <form action={sendTransfer}><input type="hidden" name="id" value={id} /><button className="btn block">خرج التحويل</button></form>
          </div>
        </div>
      )}
      {t.status === "in_transit" && (
        <div className="grid g2" style={{ alignItems: "start" }}>
          <ScanSession action={receivePiece.bind(null, id)} rows={got.map(row)} emptyText="اعمل سكان لكل قطعة وصلت" />
          <div className="stack">
            <div className="grid g2"><Stat label="اتبعت" value={items.length} /><Stat label="اتستلم" value={got.length} /></div>
            {missing.length > 0 && <div className="note warn">لسه {missing.length} قطعة ما اتعملهاش سكان استلام.</div>}
            <form action={closeReceiving}><input type="hidden" name="id" value={id} /><button className="btn block">{missing.length ? `اقفل الاستلام بعجز ${missing.length}` : "اقفل الاستلام"}</button></form>
          </div>
        </div>
      )}
      {(t.status === "received" || t.status === "received_with_diff") && (
        <>
          <div className="grid g3">
            <Stat label="اتبعت" value={items.length} />
            <Stat label="اتستلم" value={got.length} />
            <Stat label="عجز" value={missing.length} hint={missing.length ? "القطع دي محتاجة تحقيق من الشركاء" : "مفيش فرق"} />
          </div>
          {missing.length > 0 && (
            <div className="section"><h2>القطع الناقصة <Badge tone="bad">{missing.length}</Badge></h2>
              <div className="list">{missing.map((i) => <div className="item" key={i.code}><div className="t">{i.name} · {i.color} · {i.size}</div><span className="mono">{i.code}</span></div>)}</div>
            </div>
          )}
        </>
      )}
    </>
  );
}
