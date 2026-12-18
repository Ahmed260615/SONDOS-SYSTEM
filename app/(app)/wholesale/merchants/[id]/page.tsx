import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db, one, q } from "@/lib/db";
import { merchantBalance } from "@/lib/wholesale";
import { egp, day, dt } from "@/lib/format";
import { PageHead, Badge, Empty, Flash, Stat, LinkBtn } from "@/components/ui";

export default async function Merchant({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  await requireUser("partner", "factory");
  const id = Number((await params).id);
  const m = await one("select * from merchants where id=$1", [id]);
  if (!m) notFound();
  const bal = await merchantBalance(await db(), id);
  const orders = await q("select o.*, (select coalesce(sum(amount),0) from wholesale_payments where order_id=o.id) as paid from wholesale_orders o where merchant_id=$1 order by id desc", [id]);
  const pays = await q("select p.*, o.number from wholesale_payments p join wholesale_orders o on o.id=p.order_id where o.merchant_id=$1 order by p.id desc limit 30", [id]);
  return (
    <>
      <PageHead kicker="تاجر جملة" title={m.name} sub={[m.city, m.phone].filter(Boolean).join(" · ")}>
        <LinkBtn href={`/wholesale/orders/new?merchant=${id}`} icon="plus">عرض سعر جديد</LinkBtn>
      </PageHead>
      <Flash sp={await searchParams} />
      <div className="grid g3">
        <Stat label="الباقي عليه" value={egp(bal.owed)} unit="ج.م" />
        <Stat label="متأخر" value={egp(bal.overdue)} unit="ج.م" />
        <Stat label="حد الائتمان" value={m.credit_limit ? egp(m.credit_limit) : "مفتوح"} hint={m.credit_limit ? `متاح ${egp(Math.max(0, m.credit_limit - bal.owed))}` : undefined} />
      </div>
      <div className="section grid g2" style={{ alignItems: "start" }}>
        <div><h2>الأوردرات</h2><div className="list">
          {orders.length === 0 && <Empty>مفيش</Empty>}
          {orders.map((o) => (
            <Link className="item" key={o.id} href={`/wholesale/orders/${o.id}`}>
              <div><div className="t mono">{o.number}</div><div className="s">{dt(o.created_at)}{o.due_date ? ` · استحقاق ${day(o.due_date)}` : ""}</div></div>
              <div className="end"><div className="num">{egp(o.total)}</div>{o.status === "delivered" && <Badge tone={o.total - o.paid > 0.01 ? "warn" : "ok"}>{o.total - o.paid > 0.01 ? `باقي ${egp(o.total - o.paid)}` : "خالص"}</Badge>}</div>
            </Link>
          ))}
        </div></div>
        <div><h2>الدفعات</h2><div className="list">
          {pays.length === 0 && <Empty>مفيش دفعات</Empty>}
          {pays.map((p) => <div className="item" key={p.id}><div><div className="t mono">{p.number}</div><div className="s">{dt(p.created_at)} · {p.note ?? ""}</div></div><span className="num">{egp(p.amount)}</span></div>)}
        </div></div>
      </div>
    </>
  );
}
