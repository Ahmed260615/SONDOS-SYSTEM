import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { monthOf } from "@/lib/core";
import { monthSummary } from "@/lib/profit";
import { egp, monthName } from "@/lib/format";
import { PageHead, Stat, Flash, LinkBtn } from "@/components/ui";
import { Icon } from "@/components/icons";

type Alert = { text: string; href: string; tone?: "warn" | "bad" };

async function alerts(): Promise<Alert[]> {
  const a = (await one(`select
    (select count(*)::int from transfers where status='in_transit' and created_at < now() - interval '1 day') as transit_late,
    (select count(*)::int from transfers where status='received_with_diff' and received_at > now() - interval '14 days') as transfer_diff,
    (select count(*)::int from orders where status='with_courier' and shipped_at < now() - interval '5 days') as courier_late,
    (select count(*)::int from orders where status='refused' and closed_at is null) as refused_waiting,
    (select count(*)::int from pieces where status='labelled' and created_at < now() - interval '2 days') as stale_labels,
    (select count(distinct merchant_id)::int from wholesale_orders o where status='delivered' and due_date < current_date and total > (select coalesce(sum(amount),0) from wholesale_payments where order_id=o.id)+0.01) as merchants_late`))!;
  const out: Alert[] = [];
  if (a.transit_late) out.push({ text: `${a.transit_late} تحويل في الطريق من أكتر من يوم ولسه ما اتستلمش`, href: "/transfers", tone: "warn" });
  if (a.transfer_diff) out.push({ text: `${a.transfer_diff} تحويل اتستلم بعجز`, href: "/transfers", tone: "bad" });
  if (a.courier_late) out.push({ text: `${a.courier_late} أوردر مع المندوب من أكتر من 5 أيام`, href: "/shipping", tone: "warn" });
  if (a.refused_waiting) out.push({ text: `${a.refused_waiting} أوردر مرفوض قطعه لسه ما رجعتش المخزن`, href: "/orders?s=refused", tone: "bad" });
  if (a.stale_labels) out.push({ text: `${a.stale_labels} ليبل اتطبع من أكتر من يومين ومااتعملوش سكان`, href: "/production", tone: "warn" });
  if (a.merchants_late) out.push({ text: `${a.merchants_late} تاجر متأخر في الدفع`, href: "/wholesale", tone: "bad" });
  return out;
}

function Alerts({ list }: { list: Alert[] }) {
  if (!list.length) return <div className="note">مفيش حاجة محتاجة انتباه دلوقتي.</div>;
  return <div className="list">{list.map((a, i) => <Link key={i} href={a.href} className="item"><span className="row"><span className={"badge " + a.tone}>!</span>{a.text}</span><Icon name="arrow" style={{ width: 16, height: 16 }} /></Link>)}</div>;
}

export default async function Home({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const greet = `أهلاً ${user.name.split(" ")[0]}`;
  const stock = (await one(`select count(*) filter (where l.code='factory')::int as factory, count(*) filter (where l.code='store')::int as store
    from pieces p join locations l on l.id=p.location_id where p.status='in_stock'`))!;
  const today = (await one(`select coalesce(sum(total),0) as v, count(*)::int as n from sales where status='done' and (created_at at time zone 'Africa/Cairo')::date = (now() at time zone 'Africa/Cairo')::date`))!;

  if (user.role === "partner") {
    const m = monthOf();
    const s = await monthSummary(m);
    const soldMonth = (await one<{ n: number }>(`select count(*)::int as n from movements where kind in ('sold','sold_wholesale') and to_char(created_at at time zone 'Africa/Cairo', 'YYYY-MM')=$1`, [m]))!.n;
    const pending = (await one<{ n: number }>(`select count(*)::int as n from approvals a where status='pending' and (required>1 or $1) and not exists (select 1 from approval_votes v where v.approval_id=a.id and v.user_id=$2)`, [user.is_approver, user.id]))!.n;
    return (
      <>
        <PageHead kicker={monthName(m)} title={greet} />
        <Flash sp={sp} />
        {pending > 0 && <Link href="/approvals" className="alert ok" style={{ display: "flex", justifyContent: "space-between" }}><span>{pending} طلب مستني ردك</span><span>افتح الموافقات ←</span></Link>}
        <div className="grid g4">
          <Stat label="صافي ربح الشهر" value={egp(s.total.profit)} unit="ج.م" hint="المحصّل فعلاً" />
          <Stat label="قطع اتباعت الشهر ده" value={soldMonth} hint="ستور + أونلاين + جملة" />
          <Stat label="مبيعات الستور النهارده" value={egp(today.v)} unit="ج.م" hint={`${today.n} فاتورة`} />
          <Stat label="المخزون" value={stock.factory + stock.store} hint={`المصنع ${stock.factory} · الستور ${stock.store}`} />
        </div>
        <div className="section"><h2>محتاج انتباه</h2><Alerts list={await alerts()} /></div>
      </>
    );
  }

  if (user.role === "factory") {
    const c = (await one(`select (select count(*)::int from orders where status='new') as new, (select count(*)::int from orders where status='ready') as ready,
      (select count(*)::int from orders where status='refused') as refused, (select count(*)::int from wholesale_orders where status='approved') as ws,
      (select count(*)::int from pieces where status='labelled') as labels`))!;
    return (
      <>
        <PageHead kicker="المصنع" title={greet}><LinkBtn href="/production/new" icon="plus">دفعة إنتاج</LinkBtn></PageHead>
        <Flash sp={sp} />
        <div className="grid g4">
          <Link href="/orders?s=new"><Stat label="أوردرات محتاجة تجهيز" value={c.new} /></Link>
          <Link href="/shipping"><Stat label="جاهز للمندوب" value={c.ready} /></Link>
          <Link href="/wholesale"><Stat label="جملة بتتجهز" value={c.ws} /></Link>
          <Link href="/production"><Stat label="ليبلز مستنية سكان" value={c.labels} /></Link>
        </div>
        <div className="section grid g3">
          <Stat label="مخزن المصنع" value={stock.factory} />
          <Link href="/orders?s=refused"><Stat label="مرتجعات مستنية استلام" value={c.refused} /></Link>
          <Link href="/transfers"><Stat label="الستور" value={stock.store} hint="التحويل للستور من صفحة التحويلات" /></Link>
        </div>
      </>
    );
  }

  if (user.role === "cashier") {
    const incoming = await q(`select t.id, (select count(*)::int from transfer_items where transfer_id=t.id) as n from transfers t join locations l on l.id=t.to_location where l.code='store' and t.status='in_transit'`);
    return (
      <>
        <PageHead kicker="الستور" title={greet} />
        <Flash sp={sp} />
        <div className="grid g2" style={{ marginBottom: 12 }}>
          <LinkBtn href="/pos" icon="pos">فاتورة جديدة</LinkBtn>
          <LinkBtn href="/exchange" icon="exchange" ghost>استبدال</LinkBtn>
        </div>
        {incoming.map((t) => <Link key={t.id} href={`/transfers/${t.id}`} className="alert ok" style={{ display: "block" }}>تحويل #{t.id} جاي من المصنع فيه {t.n} قطعة. استلمه بالسكان ←</Link>)}
        <div className="grid g3">
          <Stat label="مبيعات النهارده" value={egp(today.v)} unit="ج.م" />
          <Stat label="فواتير" value={today.n} />
          <Stat label="قطع في الستور" value={stock.store} />
        </div>
      </>
    );
  }

  const o = (await one(`select count(*) filter (where (created_at at time zone 'Africa/Cairo')::date=(now() at time zone 'Africa/Cairo')::date)::int as today,
    count(*) filter (where status='new')::int as new, count(*) filter (where status='with_courier')::int as out, count(*) filter (where status='refused')::int as refused from orders`))!;
  return (
    <>
      <PageHead kicker="الأونلاين" title={greet}><LinkBtn href="/orders/new" icon="plus">أوردر جديد</LinkBtn></PageHead>
      <Flash sp={sp} />
      <div className="grid g4">
        <Stat label="أوردرات النهارده" value={o.today} />
        <Stat label="بتتجهز في المصنع" value={o.new} />
        <Stat label="مع المندوب" value={o.out} />
        <Stat label="مرفوض" value={o.refused} />
      </div>
    </>
  );
}
