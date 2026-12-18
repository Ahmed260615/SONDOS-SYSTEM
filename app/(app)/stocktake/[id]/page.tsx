import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { dt } from "@/lib/format";
import { PageHead, Badge, Stat, Flash } from "@/components/ui";
import { ScanSession } from "@/components/ScanSession";
import { closeStocktake, scanCount } from "../actions";

export default async function Stocktake({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  await requireUser("partner", "factory", "cashier");
  const id = Number((await params).id);
  const s = await one("select s.*, l.name as loc from stocktakes s join locations l on l.id=s.location_id where s.id=$1", [id]);
  if (!s) notFound();
  const expected = (await one<{ n: number }>("select count(*)::int as n from pieces where status='in_stock' and location_id=$1", [s.location_id]))!.n;
  const scans = await q(`select p.code, m.name, v.color, v.size, (p.status='in_stock' and p.location_id=$2) as here from stocktake_scans ss join pieces p on p.id=ss.piece_id
    join variants v on v.id=p.variant_id join models m on m.id=v.model_id where ss.stocktake_id=$1 order by ss.scanned_at desc`, [id, s.location_id]);
  const okCount = scans.filter((x) => x.here).length;
  return (
    <>
      <PageHead kicker={s.loc} title={`جرد #${id}`} sub={dt(s.created_at)} />
      <Flash sp={await searchParams} />
      <div className="grid g4">
        <Stat label="السيستم بيقول" value={s.status === "open" ? expected : "—"} />
        <Stat label="اتعمل سكان" value={scans.length} />
        <Stat label="مطابق" value={okCount} />
        <Stat label="ناقص لحد دلوقتي" value={s.status === "open" ? expected - okCount : s.result?.missing?.length ?? 0} />
      </div>
      {s.status === "open" ? (
        <div className="section grid g2" style={{ alignItems: "start" }}>
          <ScanSession action={scanCount.bind(null, id)} rows={scans.map((x) => ({ code: x.code, title: `${x.name} · ${x.color} · ${x.size}`, sub: x.here ? undefined : "مش المفروض تكون هنا" }))} />
          <form action={closeStocktake} className="card stack">
            <p className="sub small">لما تخلّص كل الرفوف، اقفل الجرد. القطع الناقصة هتروح للمسؤول يعتمد تسجيلها مفقودة.</p>
            <input type="hidden" name="id" value={id} />
            <button className="btn block">اقفل الجرد</button>
          </form>
        </div>
      ) : (
        <div className="section grid g2">
          <div><h2>ناقص <Badge tone="bad">{s.result?.missing?.length ?? 0}</Badge></h2><div className="list">{(s.result?.missing ?? []).map((c: string) => <div className="item" key={c}><span className="mono">{c}</span></div>)}</div></div>
          <div><h2>زيادة / في مكان غلط <Badge tone="warn">{s.result?.extra?.length ?? 0}</Badge></h2><div className="list">{(s.result?.extra ?? []).map((c: string) => <div className="item" key={c}><span className="mono">{c}</span></div>)}</div></div>
        </div>
      )}
    </>
  );
}
