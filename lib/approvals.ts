import "server-only";
import type { Db } from "./db";
import type { User } from "./auth";
import { addProfit, audit, locationId, move, setSetting } from "./core";

export const APPROVAL_KINDS: Record<string, { name: string; all: boolean }> = {
  discount: { name: "خصم على فاتورة", all: false },
  discount_policy: { name: "سياسة الخصومات", all: true },
  factory_price: { name: "تغيير سعر المصنع", all: true },
  stock_adjust: { name: "تعديل مخزون", all: false },
  mark_second: { name: "تحويل قطعة لسكند", all: false },
  wholesale_order: { name: "أوردر جملة", all: false },
  cancel_sale: { name: "إلغاء فاتورة", all: false },
  stocktake_close: { name: "تسوية جرد", all: false },
  transfer_shortage: { name: "عجز في تحويل", all: false },
  opening_stock: { name: "اعتماد الجرد الافتتاحي", all: true },
  month_close: { name: "تقفيل الشهر وتقسيم الأرباح", all: true },
};

export async function createApproval(d: Db, user: User, kind: keyof typeof APPROVAL_KINDS, title: string, payload: object) {
  const all = APPROVAL_KINDS[kind].all;
  const partners = (await d.one<{ n: number }>("select count(*)::int as n from users where role='partner' and active"))!.n;
  const a = (await d.one<{ id: number }>(
    "insert into approvals (kind, title, payload, required, requested_by) values ($1,$2,$3::jsonb,$4,$5) returning id",
    [kind, title, JSON.stringify(payload), all ? Math.max(partners, 1) : 1, user.id],
  ))!;
  await audit(d, user, "طلب موافقة: " + APPROVAL_KINDS[kind].name, "approval", a.id, { title, ...payload });
  return a.id;
}

export async function vote(d: Db, user: User, approvalId: number, decision: "approve" | "reject", note?: string) {
  const a = await d.one<{ id: number; kind: string; status: string; required: number; payload: any; title: string }>(
    "select * from approvals where id=$1 for update",
    [approvalId],
  );
  if (!a) throw new Error("الطلب مش موجود");
  if (a.status !== "pending") throw new Error("الطلب ده اتقفل خلاص");
  if (user.role !== "partner") throw new Error("الموافقات للمسؤولين بس");
  if (a.required === 1 && !user.is_approver) throw new Error("الطلب ده محتاج مسؤول الموافقات");
  await d.q(
    "insert into approval_votes (approval_id, user_id, decision, note) values ($1,$2,$3,$4) on conflict (approval_id, user_id) do update set decision=excluded.decision, note=excluded.note, created_at=now()",
    [approvalId, user.id, decision, note ?? null],
  );
  await audit(d, user, decision === "approve" ? "وافق على طلب" : "رفض طلب", "approval", approvalId, { title: a.title, note });
  if (decision === "reject") {
    await d.q("update approvals set status='rejected', decided_at=now() where id=$1", [approvalId]);
    await onRejected(d, user, a);
    return "rejected";
  }
  const yes = (await d.one<{ n: number }>("select count(*)::int as n from approval_votes where approval_id=$1 and decision='approve'", [approvalId]))!.n;
  if (yes >= a.required) {
    const finalStatus = a.kind === "discount" ? "approved" : "used";
    await d.q("update approvals set status=$2, decided_at=now() where id=$1", [approvalId, finalStatus]);
    await onApproved(d, user, a);
    return "approved";
  }
  return "pending";
}

async function onRejected(d: Db, _user: User, a: { kind: string; payload: any }) {
  if (a.kind === "wholesale_order") await d.q("update wholesale_orders set status='rejected' where id=$1", [a.payload.order_id]);
  if (a.kind === "month_close") await d.q("delete from month_closes where month=$1 and status='pending'", [a.payload.month]);
}

async function onApproved(d: Db, user: User, a: { id: number; kind: string; payload: any }) {
  const p = a.payload;
  switch (a.kind) {
    case "factory_price":
      await d.q("update models set factory_price=$2 where id=$1", [p.model_id, p.new_price]);
      break;
    case "discount_policy":
      await setSetting(d, "discount_policy", p.policy);
      break;
    case "mark_second":
      await d.q("update pieces set grade='second', second_price=$2, updated_at=now() where id=$1", [p.piece_id, p.second_price]);
      await d.q("insert into movements (piece_id, kind, note, user_id) values ($1,'second',$2,$3)", [p.piece_id, `سكند بسعر ${p.second_price}`, user.id]);
      break;
    case "stock_adjust": {
      const piece = await d.one<{ location_id: number }>("select location_id from pieces where id=$1", [p.piece_id]);
      if (p.action === "lost") await move(d, p.piece_id, "lost", { from: piece?.location_id, status: "lost", location: null, note: p.note, user });
      else await move(d, p.piece_id, "found", { to: p.location_id, status: "in_stock", note: p.note, user });
      break;
    }
    case "wholesale_order":
      await d.q("update wholesale_orders set status='approved' where id=$1", [p.order_id]);
      break;
    case "cancel_sale": {
      const store = await locationId(d, "store");
      const items = await d.q<{ piece_id: number; price: number; factory_price: number }>(
        "select piece_id, price, factory_price from sale_items where sale_id=$1 and not exchanged",
        [p.sale_id],
      );
      for (const it of items) await move(d, it.piece_id, "sale_cancelled", { to: store, status: "in_stock", ref_type: "sale", ref_id: p.sale_id, user });
      const sale = await d.one<{ total: number; credit_used: number; customer_id: number | null }>("select total, credit_used, customer_id from sales where id=$1", [p.sale_id]);
      const rev = items.reduce((s, i) => s + i.price, 0);
      const cost = items.reduce((s, i) => s + i.factory_price, 0);
      await addProfit(d, { source: "store", ref_type: "sale", ref_id: p.sale_id, revenue: -rev, cost: -cost, note: "إلغاء فاتورة" });
      if (sale?.credit_used && sale.customer_id) await d.q("update customers set credit=credit+$2 where id=$1", [sale.customer_id, sale.credit_used]);
      await d.q("update sales set status='cancelled' where id=$1", [p.sale_id]);
      break;
    }
    case "stocktake_close": {
      for (const id of p.missing as number[]) {
        const piece = await d.one<{ location_id: number }>("select location_id from pieces where id=$1", [id]);
        await move(d, id, "lost", { from: piece?.location_id, status: "lost", location: null, ref_type: "stocktake", ref_id: p.stocktake_id, note: "ناقص في الجرد", user });
      }
      await d.q("update stocktakes set status='closed', closed_at=now() where id=$1", [p.stocktake_id]);
      break;
    }
    case "transfer_shortage": {
      // only what is still missing now: pieces found after closing were already received
      const t = (await d.one<{ from_location: number }>("select from_location from transfers where id=$1", [p.transfer_id]))!;
      const missing = await d.q<{ piece_id: number }>(
        "select ti.piece_id from transfer_items ti join pieces pc on pc.id=ti.piece_id where ti.transfer_id=$1 and not ti.received and pc.status='in_transit'",
        [p.transfer_id],
      );
      for (const m of missing) await move(d, m.piece_id, "lost", { from: t.from_location, status: "lost", location: null, ref_type: "transfer", ref_id: p.transfer_id, note: "ناقصة في تحويل", user });
      break;
    }
    case "opening_stock":
      await d.q("update batches set status='confirmed' where id=$1", [p.batch_id]);
      break;
    case "month_close":
      await d.q("update month_closes set status='closed', closed_at=now() where month=$1", [p.month]);
      break;
  }
  await audit(d, user, "اتنفذ بعد الموافقة: " + (APPROVAL_KINDS[a.kind]?.name ?? a.kind), "approval", a.id, p);
}
