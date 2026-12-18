import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { dt } from "@/lib/format";
import { PageHead, Badge, Empty, Flash } from "@/components/ui";
import { newTransfer } from "./actions";

const ST: Record<string, [string, "ok" | "warn" | "bad" | undefined]> = {
  draft: ["بيتجهز", undefined], in_transit: ["في الطريق", "warn"], received: ["اتستلم كامل", "ok"], received_with_diff: ["اتستلم بعجز", "bad"],
};

export default async function Transfers({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const user = await requireUser("partner", "factory", "cashier");
  const rows = await q(`select t.*, f.name as fname, tl.name as tname,
      (select count(*)::int from transfer_items where transfer_id=t.id) as n,
      (select count(*)::int from transfer_items where transfer_id=t.id and received) as got
    from transfers t join locations f on f.id=t.from_location join locations tl on tl.id=t.to_location order by t.id desc limit 100`);
  return (
    <>
      <PageHead kicker="الحركة بين المكانين" title="التحويلات" sub="المصنع يبعت بالسكان، والستور يستلم بالسكان. أي فرق بيظهر فوراً." />
      <Flash sp={await searchParams} />
      <form action={newTransfer} className="card row wrap" style={{ marginBottom: 18 }}>
        <select className="input" name="dir" style={{ maxWidth: 260 }} defaultValue={user.role === "cashier" ? "store_factory" : "factory_store"}>
          <option value="factory_store">من المصنع للستور</option>
          <option value="store_factory">من الستور للمصنع (مرتجع)</option>
        </select>
        <button className="btn">تحويل جديد</button>
      </form>
      <div className="list">
        {rows.length === 0 && <Empty>مفيش تحويلات لسه</Empty>}
        {rows.map((t) => (
          <Link className="item" key={t.id} href={`/transfers/${t.id}`}>
            <div>
              <div className="t">تحويل #{t.id} · {t.fname} ← {t.tname}</div>
              <div className="s">{dt(t.created_at)}{t.status !== "draft" && ` · اتبعت ${t.n} · اتستلم ${t.got}`}</div>
            </div>
            <Badge tone={ST[t.status][1]}>{ST[t.status][0]}</Badge>
          </Link>
        ))}
      </div>
    </>
  );
}
