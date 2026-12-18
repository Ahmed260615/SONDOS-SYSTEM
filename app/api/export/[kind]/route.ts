import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";

const csv = (rows: any[]) => {
  if (!rows.length) return "\ufeff";
  const cols = Object.keys(rows[0]);
  const esc = (v: any) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(typeof v === "object" ? JSON.stringify(v) : v));
  return "\ufeff" + [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
};

const QUERIES: Record<string, string> = {
  profits: "select id, month, source, note, revenue, cost, profit, created_at from profit_entries where ($1 = '' or month=$1) order by id",
  inventory: `select p.code, m.code as model, m.name, v.color, v.size, p.status, l.name as location, p.grade, p.factory_price from pieces p
    join variants v on v.id=p.variant_id join models m on m.id=v.model_id left join locations l on l.id=p.location_id order by p.id`,
  sales: "select s.number, s.created_at, s.subtotal, s.discount, s.credit_used, s.total, s.payment_method, s.status from sales s order by s.id",
  orders: "select number, created_at, customer_name, phone, governorate, status, payment, subtotal, discount, shipping_fee, courier_cost, settlement_id from orders order by id",
  audit: "select a.id, a.created_at, u.name as user_name, a.action, a.entity, a.entity_id, a.details from audit_log a left join users u on u.id=a.user_id order by a.id",
};

export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== "partner") return new Response("forbidden", { status: 403 });
  const { kind } = await params;
  const sql = QUERIES[kind];
  if (!sql) return new Response("not found", { status: 404 });
  const month = new URL(req.url).searchParams.get("month") ?? "";
  const rows = await q(sql, kind === "profits" ? [month] : []);
  return new Response(csv(rows), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="sondos-${kind}${month ? "-" + month : ""}.csv"` },
  });
}
