"use server";
import { requireUser } from "@/lib/auth";
import { tx, money } from "@/lib/db";
import { addProfit, audit, getPiece, move, pad } from "@/lib/core";
import { createApproval } from "@/lib/approvals";
import { done, fail } from "@/lib/flash";
import type { Db } from "@/lib/db";
import type { ScanResult } from "@/components/ScanSession";

export async function addMerchant(fd: FormData) {
  const user = await requireUser("partner");
  const name = String(fd.get("name") ?? "").trim();
  if (!name) fail("/wholesale", "اكتب اسم التاجر");
  const id = await tx(async (d) => {
    const m = (await d.one<{ id: number }>("insert into merchants (name, phone, city, credit_limit, notes) values ($1,$2,$3,$4,$5) returning id",
      [name, String(fd.get("phone") ?? "") || null, String(fd.get("city") ?? "") || null, Number(fd.get("credit_limit")) || 0, String(fd.get("notes") ?? "") || null]))!;
    await audit(d, user, "أضاف تاجر جملة", "merchant", m.id, { name });
    return m.id;
  });
  done(`/wholesale/merchants/${id}`, "التاجر اتضاف");
}

async function merchantBalanceInner(d: Db, merchantId: number) {
  const r = (await d.one<{ owed: number; overdue: number }>(
    `select coalesce(sum(o.total - (select coalesce(sum(amount),0) from wholesale_payments where order_id=o.id)),0) as owed,
            coalesce(sum(o.total - (select coalesce(sum(amount),0) from wholesale_payments where order_id=o.id)) filter (where o.due_date < current_date),0) as overdue
       from wholesale_orders o where o.merchant_id=$1 and o.status='delivered'`, [merchantId]))!;
  return { owed: money(r.owed), overdue: money(r.overdue) };
}

export async function createWholesale(fd: FormData) {
  const user = await requireUser("partner", "factory");
  const merchantId = Number(fd.get("merchant_id"));
  const lines: { model: number; qty: number; price: number }[] = [];
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("qty_") && Number(v) > 0) {
      const model = Number(k.slice(4));
      lines.push({ model, qty: Number(v), price: Number(fd.get(`price_${model}`)) });
    }
  }
  if (!lines.length || lines.some((l) => !(l.price > 0))) fail(`/wholesale/orders/new?merchant=${merchantId}`, "اكتب الكميات والأسعار");
  const id = await tx(async (d) => {
    const m = (await d.one<{ name: string; credit_limit: number }>("select name, credit_limit from merchants where id=$1", [merchantId]))!;
    let total = 0, cost = 0;
    for (const l of lines) {
      const fp = (await d.one<{ factory_price: number }>("select factory_price from models where id=$1", [l.model]))!.factory_price;
      if (l.price < fp) throw new Error("في سعر جملة أقل من سعر المصنع");
      total += l.qty * l.price; cost += l.qty * fp;
    }
    const o = (await d.one<{ id: number }>(
      "insert into wholesale_orders (number, merchant_id, total, factory_cost, due_date, notes, created_by) values ('tmp',$1,$2,$3,$4,$5,$6) returning id",
      [merchantId, money(total), money(cost), String(fd.get("due_date") || "") || null, String(fd.get("notes") ?? "") || null, user.id]))!;
    await d.q("update wholesale_orders set number=$2 where id=$1", [o.id, `W-${pad(o.id, 5)}`]);
    for (const l of lines) await d.q("insert into wholesale_lines (order_id, model_id, qty, price) values ($1,$2,$3,$4)", [o.id, l.model, l.qty, l.price]);
    const bal = await merchantBalanceInner(d, merchantId);
    const flags = [bal.overdue > 0 ? `عليه ${bal.overdue} متأخر` : "", m.credit_limit && bal.owed + total > m.credit_limit ? `هيعدّي حد الائتمان (${m.credit_limit})` : ""].filter(Boolean).join(" · ");
    const appr = await createApproval(d, user, "wholesale_order", `عرض سعر جملة W-${pad(o.id, 5)} لـ ${m.name}: ${lines.reduce((s, l) => s + l.qty, 0)} قطعة بـ ${money(total)} ج.م (ربح ${money(total - cost)})${flags ? " ⚠ " + flags : ""}`, { order_id: o.id });
    await d.q("update wholesale_orders set approval_id=$2 where id=$1", [o.id, appr]);
    return o.id;
  }).catch((e) => fail(`/wholesale/orders/new?merchant=${merchantId}`, e.message));
  done(`/wholesale/orders/${id}`, "عرض السعر اتبعت لموافقة المسؤول");
}

export async function dispatchPiece(orderId: number, raw: string): Promise<ScanResult> {
  const user = await requireUser("partner", "factory");
  return tx(async (d) => {
    const o = await d.one<{ status: string }>("select status from wholesale_orders where id=$1", [orderId]);
    if (o?.status !== "approved") return { ok: false, msg: "الأوردر لازم يتوافق عليه الأول" };
    const p = await getPiece(d, raw);
    if (!p) return { ok: false, msg: "الكود مش موجود" };
    if (p.status !== "in_stock" || p.location_code !== "factory") return { ok: false, msg: `${p.code} مش متاحة في المصنع` };
    const l = await d.one<{ price: number; need: number }>(
      `select l.price, l.qty - (select count(*) from wholesale_pieces wp join pieces pp on pp.id=wp.piece_id join variants vv on vv.id=pp.variant_id where wp.order_id=$1 and vv.model_id=l.model_id) as need
         from wholesale_lines l where l.order_id=$1 and l.model_id=$2`, [orderId, p.model_id]);
    if (!l) return { ok: false, msg: `${p.model_name} مش في الأوردر` };
    if (Number(l.need) <= 0) return { ok: false, msg: `كمية ${p.model_name} اكتملت` };
    await d.q("insert into wholesale_pieces (order_id, piece_id, price, factory_price) values ($1,$2,$3,$4)", [orderId, p.id, l.price, p.factory_price]);
    await move(d, p.id, "reserved", { from: p.location_id, status: "reserved", location: p.location_id, ref_type: "wholesale", ref_id: orderId, user });
    return { ok: true, msg: `اتضافت ${p.code}`, row: { code: p.code, title: `${p.model_name} · ${p.color}`, sub: `مقاس ${p.size}` } };
  });
}

export async function deliverWholesale(fd: FormData) {
  const user = await requireUser("partner", "factory");
  const id = Number(fd.get("id"));
  const deposit = Number(fd.get("deposit")) || 0;
  await tx(async (d) => {
    const ps = await d.q<{ piece_id: number; price: number; factory_price: number }>("select piece_id, price, factory_price from wholesale_pieces where order_id=$1", [id]);
    if (!ps.length) throw new Error("مفيش قطع اتعملها سكان");
    const total = money(ps.reduce((s, p) => s + p.price, 0));
    const cost = money(ps.reduce((s, p) => s + p.factory_price, 0));
    for (const p of ps) await move(d, p.piece_id, "sold_wholesale", { status: "sold", location: null, ref_type: "wholesale", ref_id: id, user });
    await d.q("update wholesale_orders set status='delivered', delivered_at=now(), total=$2, factory_cost=$3 where id=$1", [id, total, cost]);
    await audit(d, user, "سلّم أوردر جملة", "wholesale", id, { pieces: ps.length, total, cost });
    if (deposit > 0) await recordPayment(d, user, id, deposit, String(fd.get("method") || "cash"), "مقدم عند التسليم");
  }).catch((e) => fail(`/wholesale/orders/${id}`, e.message));
  done(`/wholesale/orders/${id}`, "اتسلّم");
}

async function recordPayment(d: Db, user: any, orderId: number, amount: number, method: string, note: string | null) {
  const o = (await d.one<{ total: number; factory_cost: number; number: string; paid: number }>(
    "select total, factory_cost, number, (select coalesce(sum(amount),0) from wholesale_payments where order_id=o.id) as paid from wholesale_orders o where id=$1", [orderId]))!;
  if (amount > o.total - o.paid + 0.01) throw new Error("المبلغ أكبر من الباقي");
  await d.q("insert into wholesale_payments (order_id, amount, method, note, user_id) values ($1,$2,$3,$4,$5)", [orderId, money(amount), method, note, user.id]);
  // profit is recognised in proportion to the money collected
  const share = amount / o.total;
  await addProfit(d, { source: "wholesale", ref_type: "wholesale", ref_id: orderId, revenue: amount, cost: o.factory_cost * share, note: `${o.number}: دفعة ${money(share * 100)}%` });
  await audit(d, user, "دفعة من تاجر جملة", "wholesale", orderId, { amount, method });
}

export async function addPayment(fd: FormData) {
  const user = await requireUser("partner", "factory");
  const id = Number(fd.get("id"));
  const amount = Number(fd.get("amount"));
  if (!(amount > 0)) fail(`/wholesale/orders/${id}`, "اكتب المبلغ");
  await tx((d) => recordPayment(d, user, id, amount, String(fd.get("method") || "cash"), String(fd.get("note") ?? "") || null))
    .catch((e) => fail(`/wholesale/orders/${id}`, e.message));
  done(`/wholesale/orders/${id}`, "الدفعة اتسجلت وربحها اتوزع");
}
