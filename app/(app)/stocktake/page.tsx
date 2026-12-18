import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { dt } from "@/lib/format";
import { PageHead, Badge, Empty } from "@/components/ui";
import { openStocktake } from "./actions";

export default async function Stocktakes() {
  const user = await requireUser("partner", "factory", "cashier");
  const rows = await q(`select s.*, l.name as loc, u.name as by, (select count(*)::int from stocktake_scans where stocktake_id=s.id) as n
    from stocktakes s join locations l on l.id=s.location_id left join users u on u.id=s.created_by order by s.id desc limit 50`);
  return (
    <>
      <PageHead kicker="الضبط" title="الجرد بالسكان" sub="اعمل سكان لكل اللي على الرفوف، والسيستم يطلع الناقص والزيادة. الأفضل جرد مفاجئ من الشركاء كل فترة." />
      <form action={openStocktake} className="card row wrap" style={{ marginBottom: 18 }}>
        <select className="input" name="location" style={{ maxWidth: 220 }} defaultValue={user.role === "cashier" ? "store" : "factory"}>
          <option value="factory">مخزن المصنع</option><option value="store">الستور</option>
        </select>
        <button className="btn">ابدأ جرد</button>
      </form>
      <div className="list">
        {rows.length === 0 && <Empty>مفيش جرد لسه</Empty>}
        {rows.map((s) => (
          <Link className="item" key={s.id} href={`/stocktake/${s.id}`}>
            <div><div className="t">جرد #{s.id} · {s.loc}</div><div className="s">{dt(s.created_at)} · {s.by} · {s.n} سكان</div></div>
            {s.status === "open" ? <Badge tone="warn">شغال</Badge> : s.result?.missing?.length ? <Badge tone="bad">عجز {s.result.missing.length}</Badge> : <Badge tone="ok">مطابق</Badge>}
          </Link>
        ))}
      </div>
    </>
  );
}
