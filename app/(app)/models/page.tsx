import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { PageHead, LinkBtn, Money, Empty, Badge } from "@/components/ui";

export default async function Models() {
  const user = await requireUser("partner", "factory");
  const rows = await q(`
    select m.*, (select price from prices where model_id=m.id and channel='store') as store_price,
      (select count(*)::int from variants where model_id=m.id) as variants,
      (select count(*)::int from pieces p join variants v on v.id=p.variant_id where v.model_id=m.id and p.status='in_stock') as in_stock,
      (select count(*)::int from pieces p join variants v on v.id=p.variant_id where v.model_id=m.id and p.status='sold') as sold
    from models m order by m.active desc, m.created_at desc`);
  return (
    <>
      <PageHead kicker="الكتالوج" title="الموديلات والأسعار" sub="كل موديل بألوانه ومقاساته، وسعر المصنع وأسعار البيع في كل قناة">
        {user.role === "partner" && <LinkBtn href="/models/new" icon="plus">موديل جديد</LinkBtn>}
      </PageHead>
      <div className="list">
        {rows.length === 0 && <Empty>لسه مفيش موديلات. ابدأ بإضافة أول موديل.</Empty>}
        {rows.map((m) => (
          <Link className="item" key={m.id} href={`/models/${m.id}`}>
            <div>
              <div className="t">{m.name} {!m.active && <Badge>موقوف</Badge>}</div>
              <div className="s"><span className="mono">{m.code}</span> · {m.variants} لون×مقاس · متاح {m.in_stock} · اتباع {m.sold}</div>
            </div>
            <div className="end">
              <div className="small muted">مصنع <Money v={m.factory_price} /></div>
              <div><Money v={m.store_price} /> <span className="small muted">ج.م</span></div>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
