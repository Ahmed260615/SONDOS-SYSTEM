import { notFound } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { dt } from "@/lib/format";
import { PageHead, Flash, Badge, Stat } from "@/components/ui";
import { Icon } from "@/components/icons";
import { ScanSession } from "@/components/ScanSession";
import { confirmPiece, requestOpeningApproval } from "../actions";

export default async function BatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  await requireUser("partner", "factory");
  const id = Number((await params).id);
  const b = await one("select b.*, l.name as loc from batches b join locations l on l.id=b.location_id where b.id=$1", [id]);
  if (!b) notFound();
  const lines = await q(`select m.name, v.color, v.size, count(*)::int as n, count(*) filter (where p.status='labelled')::int as pending
    from pieces p join variants v on v.id=p.variant_id join models m on m.id=v.model_id where p.batch_id=$1 group by 1,2,3 order by 1,2,3`, [id]);
  const scanned = await q(`select p.code, m.name, v.color, v.size from pieces p join variants v on v.id=p.variant_id join models m on m.id=v.model_id
    where p.batch_id=$1 and p.status<>'labelled' order by p.updated_at desc limit 30`, [id]);
  const total = lines.reduce((s, l) => s + l.n, 0);
  const pending = lines.reduce((s, l) => s + l.pending, 0);
  const appr = await one("select status from approvals where kind='opening_stock' and (payload->>'batch_id')::int=$1 order by id desc", [id]);
  const action = confirmPiece.bind(null, id);
  return (
    <>
      <PageHead kicker={`${b.kind === "opening" ? "جرد افتتاحي" : "دفعة إنتاج"} · ${b.loc}`} title={`دفعة #${id}`} sub={dt(b.created_at)}>
        <Link className="btn ghost" href={`/labels/${id}`} target="_blank"><Icon name="print" />ليبل حراري</Link>
        <Link className="btn ghost" href={`/labels/${id}?format=a4`} target="_blank"><Icon name="print" />شيت A4</Link>
      </PageHead>
      <Flash sp={await searchParams} />
      <div className="grid g3">
        <Stat label="إجمالي القطع" value={total} />
        <Stat label="اتأكدت بالسكان" value={total - pending} />
        <Stat label="لسه" value={pending} hint={pending ? "الليبلز دي اتطبعت ولسه ما اتلزقتش أو ما اتعملهاش سكان" : "كله تمام"} />
      </div>
      {b.kind === "opening" && (
        <div className="card section between wrap">
          <div><h2 style={{ margin: 0 }}>اعتماد الجرد الافتتاحي</h2><p className="sub small">نقطة البداية الرسمية للمخزون. بيحتاج موافقة كل المسؤولين.</p></div>
          {b.status === "confirmed" ? <Badge tone="ok">معتمد</Badge> : appr?.status === "pending" ? <Badge tone="warn">مستني موافقة المسؤولين</Badge> : (
            <form action={requestOpeningApproval}><input type="hidden" name="id" value={id} /><button className="btn" disabled={pending > 0}>ابعت للاعتماد</button></form>
          )}
        </div>
      )}
      <div className="section grid g2" style={{ alignItems: "start" }}>
        <div>
          <h2>سكان تأكيد</h2>
          <ScanSession action={action} rows={scanned.map((s) => ({ code: s.code, title: `${s.name} · ${s.color}`, sub: `مقاس ${s.size}` }))} emptyText="اعمل سكان لكل قطعة بعد ما تلزق الليبل" />
        </div>
        <div>
          <h2>محتوى الدفعة</h2>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>الموديل</th><th>اللون</th><th>المقاس</th><th className="r">العدد</th><th className="r">لسه</th></tr></thead>
              <tbody>{lines.map((l, i) => <tr key={i}><td>{l.name}</td><td>{l.color}</td><td>{l.size}</td><td className="r num">{l.n}</td><td className="r">{l.pending ? <Badge tone="warn">{l.pending}</Badge> : "—"}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
