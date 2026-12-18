import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { PAYMENT_NAMES } from "@/lib/core";
import { dt, egp } from "@/lib/format";
import { PageHead, Badge, Empty, Stat, LinkBtn } from "@/components/ui";

export default async function Sales({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  await requireUser("partner", "cashier");
  const day = (await searchParams).day ?? new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  const rows = await q(`select s.*, u.name as cashier, c.phone, (select count(*)::int from sale_items where sale_id=s.id) as n
    from sales s left join users u on u.id=s.cashier_id left join customers c on c.id=s.customer_id
    where (s.created_at at time zone 'Africa/Cairo')::date = $1::date order by s.id desc`, [day]);
  const ok = rows.filter((r) => r.status === "done");
  const by = (m: string) => ok.filter((r) => r.payment_method === m).reduce((s, r) => s + r.total, 0);
  return (
    <>
      <PageHead kicker="الستور" title="فواتير اليوم" sub={day}>
        <form className="row"><input className="input" type="date" name="day" defaultValue={day} /><button className="btn ghost">عرض</button></form>
        <LinkBtn href="/pos" icon="pos">فاتورة جديدة</LinkBtn>
      </PageHead>
      <div className="grid g4">
        <Stat label="إجمالي المحصّل" value={egp(ok.reduce((s, r) => s + r.total, 0))} unit="ج.م" hint={`${ok.length} فاتورة`} />
        <Stat label="كاش في الدرج" value={egp(by("cash"))} unit="ج.م" />
        <Stat label="فيزا" value={egp(by("card"))} unit="ج.م" />
        <Stat label="إنستاباي + فودافون" value={egp(by("instapay") + by("vodafone"))} unit="ج.م" />
      </div>
      <div className="list section">
        {rows.length === 0 && <Empty>مفيش فواتير في اليوم ده</Empty>}
        {rows.map((s) => (
          <Link className="item" key={s.id} href={`/sales/${s.id}`}>
            <div>
              <div className="t"><span className="mono">{s.number}</span> · {s.n} قطعة {s.status === "cancelled" && <Badge tone="bad">ملغية</Badge>} {s.discount > 0 && <Badge tone="warn">خصم</Badge>}</div>
              <div className="s">{dt(s.created_at)} · {s.cashier} · {PAYMENT_NAMES[s.payment_method]}{s.phone ? ` · ${s.phone}` : ""}</div>
            </div>
            <div className="num" style={{ fontSize: 18 }}>{egp(s.total)}</div>
          </Link>
        ))}
      </div>
    </>
  );
}
