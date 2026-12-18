import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { ORDER_STATUS } from "@/lib/core";
import { dt, egp } from "@/lib/format";
import { PageHead, Badge, Empty, LinkBtn, STATUS_TONE } from "@/components/ui";

const TABS = [["open", "شغالة"], ["new", "جديد"], ["ready", "جاهز"], ["with_courier", "مع المندوب"], ["refused", "مرفوض"], ["done", "منتهية"]];

export default async function Orders({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const user = await requireUser("partner", "factory", "moderator");
  const s = (await searchParams).s ?? "open";
  const where = s === "open" ? "status in ('new','ready','with_courier','refused')" : s === "done" ? "status in ('delivered','returned','cancelled')" : "status=$1";
  const rows = await q(`select o.*, (select coalesce(sum(qty),0)::int from order_lines where order_id=o.id) as n from orders o
    where ${where} order by o.id desc limit 200`, s === "open" || s === "done" ? [] : [s]);
  return (
    <>
      <PageHead kicker="الأونلاين" title="الأوردرات" sub="الموديريتور بتدخل الأوردر، والمصنع بيجهزه بالسكان ويسلمه لشركة الشحن">
        {(user.role === "moderator" || user.role === "partner") && <LinkBtn href="/orders/new" icon="plus">أوردر جديد</LinkBtn>}
      </PageHead>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        {TABS.map(([k, l]) => <Link key={k} href={`/orders?s=${k}`} className={"btn sm " + (s === k ? "" : "ghost")}>{l}</Link>)}
      </div>
      <div className="list">
        {rows.length === 0 && <Empty>مفيش أوردرات هنا</Empty>}
        {rows.map((o) => (
          <Link className="item" key={o.id} href={`/orders/${o.id}`}>
            <div>
              <div className="t"><span className="mono">{o.number}</span> · {o.customer_name} {o.is_exchange && <Badge>استبدال</Badge>}</div>
              <div className="s">{o.governorate} · {o.n} قطعة · {dt(o.created_at)}</div>
            </div>
            <div className="end">
              <div className="num">{egp(o.subtotal - o.discount + o.shipping_fee)}</div>
              <Badge tone={STATUS_TONE[o.status]}>{ORDER_STATUS[o.status]}</Badge>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
