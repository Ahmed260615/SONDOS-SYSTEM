import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { dt } from "@/lib/format";
import { PageHead, LinkBtn, Badge, Empty } from "@/components/ui";

export default async function Production() {
  await requireUser("partner", "factory");
  const rows = await q(`select b.*, l.name as loc, u.name as by,
      (select count(*)::int from pieces where batch_id=b.id) as total,
      (select count(*)::int from pieces where batch_id=b.id and status='labelled') as pending
    from batches b join locations l on l.id=b.location_id left join users u on u.id=b.created_by order by b.id desc limit 100`);
  return (
    <>
      <PageHead kicker="المصنع" title="الإنتاج والليبلز" sub="سجّل الإنتاج، اطبع ليبل لكل قطعة، واعمل سكان. القطعة مش بتتحسب في المخزون غير بعد السكان.">
        <LinkBtn href="/production/new" icon="plus">دفعة جديدة</LinkBtn>
      </PageHead>
      <div className="list">
        {rows.length === 0 && <Empty>لسه مفيش دفعات. أول خطوة: الجرد الافتتاحي للبضاعة الموجودة.</Empty>}
        {rows.map((b) => (
          <Link className="item" key={b.id} href={`/production/${b.id}`}>
            <div>
              <div className="t">{b.kind === "opening" ? "جرد افتتاحي" : "دفعة إنتاج"} #{b.id} · {b.loc}</div>
              <div className="s">{dt(b.created_at)} · {b.by}</div>
            </div>
            <div className="end">
              <div className="num" style={{ fontSize: 20 }}>{b.total}</div>
              {b.pending > 0 ? <Badge tone="warn">{b.pending} من غير سكان</Badge> : <Badge tone="ok">كله اتأكد</Badge>}
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
