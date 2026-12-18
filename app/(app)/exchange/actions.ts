"use server";
import { requireUser } from "@/lib/auth";
import { db, tx, money } from "@/lib/db";
import { addProfit, audit, getPiece, getSettings, move, priceFor } from "@/lib/core";
import type { Db } from "@/lib/db";

async function findSoldItem(d: Db, code: string) {
  const p = await getPiece(d, code);
  if (!p) return { err: "الكود ده مش موجود. من غير كود سليم مفيش استبدال." };
  if (p.status !== "sold") return { err: `${p.code} مش متسجلة إنها اتباعت` };
  const si = await d.one<{ id: number; price: number; factory_price: number; sale_id: number; number: string; created_at: string; customer_id: number | null; hours: number }>(
    `select si.id, si.price, si.factory_price, s.id as sale_id, s.number, s.created_at, s.customer_id,
            extract(epoch from now()-s.created_at)/3600 as hours
       from sale_items si join sales s on s.id=si.sale_id
      where si.piece_id=$1 and not si.exchanged and s.status='done' order by si.id desc limit 1`,
    [p.id],
  );
  if (!si) return { err: `${p.code} ما اتباعتش من الستور (يمكن أونلاين أو جملة)` };
  return { p, si };
}

export async function checkOld(code: string) {
  await requireUser("partner", "cashier");
  const d = await db();
  const r = await findSoldItem(d, code);
  if ("err" in r) return { ok: false as const, msg: String(r.err) };
  const s = await getSettings();
  const hours = Number(r.si.hours);
  if (hours > s.exchange_hours) return { ok: false as const, msg: `عدّى ${Math.floor(hours)} ساعة على البيع. الاستبدال مسموح خلال ${s.exchange_hours} ساعة بس.` };
  return { ok: true as const, code: r.p.code, title: `${r.p.model_name} · ${r.p.color} · ${r.p.size}`, price: r.si.price, sale: r.si.number, hoursLeft: Math.floor(s.exchange_hours - hours) };
}

export async function checkNew(code: string) {
  await requireUser("partner", "cashier");
  const p = await getPiece(await db(), code);
  if (!p) return { ok: false as const, msg: "الكود مش موجود" };
  if (p.status !== "in_stock" || p.location_code !== "store") return { ok: false as const, msg: `${p.code} مش متاحة في الستور` };
  return { ok: true as const, code: p.code, title: `${p.model_name} · ${p.color} · ${p.size}`, price: priceFor(p, "store") };
}

export async function doExchange(input: { oldCode: string; newCode: string; settlement: "paid" | "cash_back" | "credit" | "none"; phone?: string; method?: string }) {
  const user = await requireUser("partner", "cashier");
  const s = await getSettings();
  try {
    return await tx(async (d) => {
      const r = await findSoldItem(d, input.oldCode);
      if ("err" in r) throw new Error(r.err);
      if (Number(r.si.hours) > s.exchange_hours) throw new Error("عدّت مدة الاستبدال");
      const n = await getPiece(d, input.newCode);
      const store = (await d.one<{ id: number }>("select id from locations where code='store'"))!.id;
      if (!n || n.status !== "in_stock" || n.location_id !== store) throw new Error("القطعة الجديدة مش متاحة");
      const newPrice = priceFor(n, "store");
      const diff = money(newPrice - r.si.price);
      let settlement = input.settlement;
      if (diff === 0) settlement = "none";
      if (diff > 0 && settlement !== "paid") throw new Error("العميل لازم يدفع الفرق");
      if (diff < 0 && !["cash_back", "credit"].includes(settlement)) throw new Error("اختار: فرق كاش ولا رصيد");
      let customerId = r.si.customer_id;
      if (settlement === "credit") {
        const phone = input.phone?.replace(/\s/g, "");
        if (!phone && !customerId) throw new Error("الرصيد محتاج رقم موبايل العميل");
        if (phone) customerId = (await d.one<{ id: number }>("insert into customers (phone) values ($1) on conflict (phone) do update set phone=excluded.phone returning id", [phone]))!.id;
        await d.q("update customers set credit=credit+$2 where id=$1", [customerId, -diff]);
      }
      await d.q("update sale_items set exchanged=true where id=$1", [r.si.id]);
      await move(d, r.p.id, "exchange_return", { to: store, status: "in_stock", ref_type: "sale", ref_id: r.si.sale_id, user });
      await d.q("insert into sale_items (sale_id, piece_id, list_price, price, factory_price) values ($1,$2,$3,$3,$4)", [r.si.sale_id, n.id, newPrice, n.factory_price]);
      await move(d, n.id, "sold", { from: store, status: "sold", location: null, ref_type: "sale", ref_id: r.si.sale_id, note: "استبدال", user });
      const ex = (await d.one<{ id: number }>(
        "insert into exchanges (sale_item_id, old_piece_id, new_piece_id, old_price, new_price, difference, settlement, user_id) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id",
        [r.si.id, r.p.id, n.id, r.si.price, newPrice, diff, settlement, user.id],
      ))!;
      await addProfit(d, { source: "exchange", ref_type: "exchange", ref_id: ex.id, revenue: -r.si.price, cost: -r.si.factory_price, note: `رجوع ${r.p.code}` });
      await addProfit(d, { source: "exchange", ref_type: "exchange", ref_id: ex.id, revenue: newPrice, cost: n.factory_price, note: `بدلها ${n.code}` });
      await audit(d, user, "استبدال", "exchange", ex.id, { old: r.p.code, new: n.code, diff, settlement, sale: r.si.number, method: input.method });
      return { ok: true as const, saleId: r.si.sale_id, diff, settlement };
    });
  } catch (e: any) {
    return { ok: false as const, msg: e.message as string };
  }
}
