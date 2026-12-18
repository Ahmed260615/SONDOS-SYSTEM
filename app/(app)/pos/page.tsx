import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { getSettings } from "@/lib/core";
import { PageHead } from "@/components/ui";
import { Pos } from "./Pos";

export default async function PosPage() {
  await requireUser("partner", "cashier");
  const s = await getSettings();
  const today = new Date().toISOString().slice(0, 10);
  const codes = s.discount_policy.codes.filter((c) => (!c.from || c.from <= today) && (!c.to || c.to >= today)).map((c) => ({ code: c.code, percent: c.percent }));
  const incoming = await q(`select t.id, (select count(*)::int from transfer_items where transfer_id=t.id) as n from transfers t
    join locations l on l.id=t.to_location where l.code='store' and t.status='in_transit' order by t.id`);
  return (
    <>
      <PageHead title="فاتورة جديدة" />
      {incoming.map((t) => (
        <Link key={t.id} href={`/transfers/${t.id}`} className="alert warn" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <span>بضاعة جاية من المصنع: {t.n} قطعة</span><span>استلمها ←</span>
        </Link>
      ))}
      <Pos codes={codes} />
    </>
  );
}
