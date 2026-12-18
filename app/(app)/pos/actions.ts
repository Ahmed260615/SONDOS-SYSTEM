"use server";
import { requireUser } from "@/lib/auth";
import { db, one, tx, money } from "@/lib/db";
import { addProfit, audit, getPiece, getSettings, move, pad, priceFor } from "@/lib/core";
import { createApproval } from "@/lib/approvals";

export interface CartPiece { code: string; title: string; sub: string; price: number; second: boolean }

export async function posLookup(raw: string): Promise<{ ok: true; piece: CartPiece } | { ok: false; msg: string }> {
  await requireUser("partner", "cashier");
  const p = await getPiece(await db(), raw);
  if (!p) return { ok: false, msg: "الكود ده مش موجود على السيستم" };
  if (p.status !== "in_stock" || p.location_code !== "store")
    return { ok: false, msg: `${p.code} مش متاحة للبيع في الستور (${p.location_name ?? "—"})` };
  return {
    ok: true,
    piece: { code: p.code, title: `${p.model_name} · ${p.color}`, sub: `مقاس ${p.size}`, price: priceFor(p, "store"), second: p.grade === "second" },
  };
}

export async function customerLookup(phone: string) {
  await requireUser("partner", "cashier");
  const c = await one<{ name: string; credit: number }>("select name, credit from customers where phone=$1", [phone.trim()]);
  return c ?? null;
}

export async function requestDiscount(codes: string[], amount: number, reason: string) {
  const user = await requireUser("partner", "cashier");
  if (!(amount > 0)) return { ok: false as const, msg: "اكتب قيمة الخصم" };
  const id = await tx((d) =>
    createApproval(d, user, "discount", `خصم ${amount} ج.م على ${codes.length} قطعة: ${reason || "من غير سبب"}`, { codes, amount: money(amount), reason }),
  );
  return { ok: true as const, id };
}

export async function approvalStatus(id: number) {
  await requireUser("partner", "cashier");
  const a = await one<{ status: string; payload: any }>("select status, payload from approvals where id=$1", [id]);
  return a ? { status: a.status, amount: Number(a.payload.amount) } : null;
}

export async function completeSale(input: {
  codes: string[];
  phone?: string;
  name?: string;
  method: string;
  discountCode?: string;
  approvalId?: number;
  useCredit?: boolean;
}): Promise<{ ok: true; id: number } | { ok: false; msg: string }> {
  const user = await requireUser("partner", "cashier");
  if (!input.codes.length) return { ok: false, msg: "الفاتورة فاضية" };
  if (!["cash", "card", "instapay", "vodafone"].includes(input.method)) return { ok: false, msg: "اختار طريقة الدفع" };
  const s = await getSettings();
  try {
    return await tx(async (d) => {
      const store = (await d.one<{ id: number }>("select id from locations where code='store'"))!.id;
      const pieces = [];
      for (const c of [...new Set(input.codes)]) {
        const p = await getPiece(d, c);
        if (!p || p.status !== "in_stock" || p.location_id !== store) throw new Error(`${c} مش متاحة للبيع`);
        pieces.push(p);
      }
      const subtotal = money(pieces.reduce((t, p) => t + priceFor(p, "store"), 0));
      let discount = 0;
      let approvalId: number | null = null;
      let code: string | null = null;
      if (input.discountCode) {
        const today = new Date().toISOString().slice(0, 10);
        const dc = s.discount_policy.codes.find((x) => x.code.toUpperCase() === input.discountCode!.toUpperCase());
        if (!dc || (dc.from && today < dc.from) || (dc.to && today > dc.to)) throw new Error("كود الخصم مش صالح");
        discount = money((subtotal * dc.percent) / 100);
        code = dc.code;
      } else if (input.approvalId) {
        const a = await d.one<{ status: string; payload: any }>("select status, payload from approvals where id=$1 and kind='discount'", [input.approvalId]);
        if (!a || a.status !== "approved") throw new Error("الخصم لسه ما اتوافقش عليه");
        discount = Math.min(Number(a.payload.amount), subtotal);
        approvalId = input.approvalId;
        await d.q("update approvals set status='used' where id=$1", [approvalId]);
      }
      // seconds can never go below factory price
      const ratio = subtotal ? (subtotal - discount) / subtotal : 1;
      for (const p of pieces) {
        if (priceFor(p, "store") * ratio < p.factory_price - 0.01) throw new Error(`الخصم بينزّل ${p.code} تحت سعر المصنع`);
      }
      let customerId: number | null = null;
      let creditUsed = 0;
      const phone = input.phone?.replace(/\s/g, "");
      if (phone) {
        const c = (await d.one<{ id: number; credit: number }>(
          "insert into customers (phone, name) values ($1,$2) on conflict (phone) do update set name=coalesce(nullif($2,''), customers.name) returning id, credit",
          [phone, input.name ?? ""],
        ))!;
        customerId = c.id;
        if (input.useCredit && c.credit > 0) {
          creditUsed = money(Math.min(c.credit, subtotal - discount));
          await d.q("update customers set credit=credit-$2 where id=$1", [c.id, creditUsed]);
        }
      }
      const total = money(subtotal - discount - creditUsed);
      const sale = (await d.one<{ id: number }>(
        `insert into sales (number, location_id, cashier_id, customer_id, subtotal, discount, credit_used, total, payment_method, discount_code, approval_id)
         values ('tmp',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
        [store, user.id, customerId, subtotal, money(discount), creditUsed, total, input.method, code, approvalId],
      ))!;
      await d.q("update sales set number=$2 where id=$1", [sale.id, `S-${pad(sale.id)}`]);
      let cost = 0;
      for (const p of pieces) {
        const list = priceFor(p, "store");
        await d.q("insert into sale_items (sale_id, piece_id, list_price, price, factory_price) values ($1,$2,$3,$4,$5)", [sale.id, p.id, list, money(list * ratio), p.factory_price]);
        await move(d, p.id, "sold", { from: store, status: "sold", location: null, ref_type: "sale", ref_id: sale.id, user });
        cost += p.factory_price;
      }
      await addProfit(d, { source: "store", ref_type: "sale", ref_id: sale.id, revenue: subtotal - discount, cost, note: `فاتورة S-${pad(sale.id)}` });
      await audit(d, user, "فاتورة بيع", "sale", sale.id, { pieces: pieces.length, subtotal, discount, credit: creditUsed, total, method: input.method, code, approvalId });
      return { ok: true as const, id: sale.id };
    });
  } catch (e: any) {
    return { ok: false, msg: e.message };
  }
}
