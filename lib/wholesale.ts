import "server-only";
import { money, type Db } from "./db";

export async function merchantBalance(d: Db, merchantId: number) {
  const r = (await d.one<{ owed: number; overdue: number }>(
    `select coalesce(sum(o.total - (select coalesce(sum(amount),0) from wholesale_payments where order_id=o.id)),0) as owed,
            coalesce(sum(o.total - (select coalesce(sum(amount),0) from wholesale_payments where order_id=o.id)) filter (where o.due_date < current_date),0) as overdue
       from wholesale_orders o where o.merchant_id=$1 and o.status='delivered'`, [merchantId]))!;
  return { owed: money(r.owed), overdue: money(r.overdue) };
}
