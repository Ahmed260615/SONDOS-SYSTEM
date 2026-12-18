import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { getSettings } from "@/lib/core";
import { PageHead, Flash } from "@/components/ui";
import { OrderForm } from "./OrderForm";
import { createOrder } from "../actions";

export default async function NewOrder({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await requireUser("partner", "moderator");
  const s = await getSettings();
  // available = in factory stock minus what open orders still need
  const variants = await q(`select v.id, m.name || ' · ' || v.color || ' · ' || v.size as label, pr.price,
      (select count(*)::int from pieces p join locations l on l.id=p.location_id where p.variant_id=v.id and p.status='in_stock' and l.code='factory')
      - (select coalesce(sum(ol.qty - (select count(*) from order_pieces op where op.line_id=ol.id)),0)::int
          from order_lines ol join orders o on o.id=ol.order_id where ol.variant_id=v.id and o.status='new') as available
    from variants v join models m on m.id=v.model_id join prices pr on pr.model_id=m.id and pr.channel='online' where m.active order by m.name, v.color, v.size`);
  return (
    <>
      <PageHead kicker="الأونلاين" title="أوردر جديد" sub="المتاح = اللي في مخزن المصنع ناقص اللي محجوز لأوردرات لسه بتتجهز" />
      <Flash sp={await searchParams} />
      <OrderForm variants={variants as any} action={createOrder} defaultCost={s.courier.default_cost} />
    </>
  );
}
