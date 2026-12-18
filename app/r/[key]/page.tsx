import { notFound } from "next/navigation";
import { one, q } from "@/lib/db";
import { getSettings } from "@/lib/core";
import { Receipt } from "@/components/Receipt";

export const metadata = { title: "فاتورة" };

export default async function PublicReceipt({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const sale = await one("select * from sales where public_key=$1", [key]);
  if (!sale) notFound();
  const items = await q(`select p.code, m.name, v.color, v.size, si.list_price, si.exchanged from sale_items si join pieces p on p.id=si.piece_id
    join variants v on v.id=p.variant_id join models m on m.id=v.model_id where si.sale_id=$1 order by si.id`, [sale.id]);
  const s = await getSettings();
  return <main style={{ padding: "32px 16px" }}><Receipt sale={sale} items={items} brand={s.brand.name} /></main>;
}
