"use server";
import { requireUser } from "@/lib/auth";
import { tx, money } from "@/lib/db";
import { addProfit, audit, getPiece, getSettings, move, pad } from "@/lib/core";
import { done, fail } from "@/lib/flash";
import type { ScanResult } from "@/components/ScanSession";

export async function createOrder(fd: FormData) {
  const user = await requireUser("partner", "moderator");
  const lines: { variant: number; qty: number }[] = JSON.parse(String(fd.get("lines") || "[]"));
  const f = (k: string) => String(fd.get(k) ?? "").trim();
  if (!lines.length) fail("/orders/new", "ضيف قطعة واحدة على الأقل");
  if (!f("customer_name") || !f("phone") || !f("address") || !f("governorate")) fail("/orders/new", "كمّل بيانات العميل والعنوان");
  const s = await getSettings();
  const exchangeOf = Number(f("exchange_of")) || null;
  let id = 0;
  try {
    id = await tx(async (d) => {
      let subtotal = 0;
      const priced = [];
      for (const l of lines) {
        const v = await d.one<{ price: number }>("select p.price from variants v join prices p on p.model_id=v.model_id and p.channel='online' where v.id=$1", [l.variant]);
        if (!v || !(l.qty > 0)) throw new Error("في سطر غلط");
        priced.push({ ...l, price: v.price });
        subtotal += v.price * l.qty;
      }
      let discount = 0;
      if (exchangeOf) {
        const old = await d.one<{ v: number }>("select coalesce(sum(price),0) as v from order_pieces where order_id=$1 and not returned", [exchangeOf]);
        if (!old?.v) throw new Error("الأوردر الأصلي مش موجود أو مفيهوش قطع");
        discount = Math.min(old.v, subtotal);
      } else if (f("discount_code")) {
        const today = new Date().toISOString().slice(0, 10);
        const dc = s.discount_policy.codes.find((x) => x.code.toUpperCase() === f("discount_code").toUpperCase());
        if (!dc || (dc.from && today < dc.from) || (dc.to && today > dc.to)) throw new Error("كود الخصم مش صالح");
        discount = (subtotal * dc.percent) / 100;
      }
      const o = (await d.one<{ id: number }>(
        `insert into orders (number, customer_name, phone, governorate, address, notes, shipping_fee, courier_cost, payment, subtotal, discount, moderator_id, is_exchange, exchange_of)
         values ('tmp',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
        [f("customer_name"), f("phone"), f("governorate"), f("address"), f("notes") || null, money(Number(f("shipping_fee")) || 0),
         money(Number(f("courier_cost")) || s.courier.default_cost), f("payment") === "prepaid" ? "prepaid" : "cod", money(subtotal), money(discount), user.id, !!exchangeOf, exchangeOf],
      ))!;
      await d.q("update orders set number=$2 where id=$1", [o.id, `O-${pad(o.id)}`]);
      for (const l of priced) await d.q("insert into order_lines (order_id, variant_id, qty, price) values ($1,$2,$3,$4)", [o.id, l.variant, l.qty, l.price]);
      await audit(d, user, exchangeOf ? "أوردر استبدال أونلاين" : "أوردر أونلاين جديد", "order", o.id, { subtotal, discount, lines: priced.length });
      return o.id;
    });
  } catch (e: any) {
    fail("/orders/new", e.message);
  }
  done(`/orders/${id}`, "الأوردر اتسجل ووصل للمصنع يتجهز");
}

export async function pickPiece(orderId: number, raw: string): Promise<ScanResult> {
  const user = await requireUser("partner", "factory");
  return tx(async (d) => {
    const o = await d.one<{ status: string }>("select status from orders where id=$1", [orderId]);
    if (!o || o.status !== "new") return { ok: false, msg: "الأوردر مش في مرحلة التجهيز" };
    const p = await getPiece(d, raw);
    if (!p) return { ok: false, msg: "الكود مش موجود" };
    if (p.status !== "in_stock" || p.location_code !== "factory") return { ok: false, msg: `${p.code} مش متاحة في مخزن المصنع` };
    const line = await d.one<{ id: number; price: number; need: number }>(
      `select l.id, l.price, l.qty - (select count(*) from order_pieces op where op.line_id=l.id) as need
         from order_lines l where l.order_id=$1 and l.variant_id=$2 order by l.id limit 1`,
      [orderId, p.variant_id],
    );
    if (!line) return { ok: false, msg: `${p.model_name} · ${p.color} · ${p.size} مش مطلوبة في الأوردر ده` };
    if (Number(line.need) <= 0) return { ok: false, msg: "الكمية المطلوبة من الصنف ده اكتملت" };
    await d.q("insert into order_pieces (order_id, piece_id, line_id, price, factory_price) values ($1,$2,$3,$4,$5)", [orderId, p.id, line.id, line.price, p.factory_price]);
    await move(d, p.id, "reserved", { from: p.location_id, status: "reserved", location: p.location_id, ref_type: "order", ref_id: orderId, user });
    const left = (await d.one<{ n: number }>(
      "select coalesce(sum(qty),0)::int - (select count(*)::int from order_pieces where order_id=$1) as n from order_lines where order_id=$1",
      [orderId],
    ))!.n;
    if (left === 0) await d.q("update orders set status='ready' where id=$1", [orderId]);
    return { ok: true, msg: left ? `تمام، فاضل ${left}` : "الأوردر كمل وبقى جاهز للشحن", row: { code: p.code, title: `${p.model_name} · ${p.color}`, sub: `مقاس ${p.size}` } };
  });
}

export async function setOrderStatus(fd: FormData) {
  const user = await requireUser("partner", "factory", "moderator");
  const id = Number(fd.get("id"));
  const to = String(fd.get("to"));
  await tx(async (d) => {
    const o = (await d.one<{ status: string; number: string }>("select status, number from orders where id=$1", [id]))!;
    const allowed: Record<string, string[]> = { cancelled: ["new", "ready"], delivered: ["with_courier"], refused: ["with_courier"] };
    if (!allowed[to]?.includes(o.status)) throw new Error("مينفعش تغير الحالة دي من هنا");
    if (to === "cancelled") {
      const ps = await d.q<{ piece_id: number; location_id: number }>("select op.piece_id, p.location_id from order_pieces op join pieces p on p.id=op.piece_id where order_id=$1", [id]);
      for (const p of ps) await move(d, p.piece_id, "unreserved", { to: p.location_id, status: "in_stock", ref_type: "order", ref_id: id, user });
      await d.q("delete from order_pieces where order_id=$1", [id]);
    }
    if (to === "delivered") {
      const ps = await d.q<{ piece_id: number }>("select piece_id from order_pieces where order_id=$1", [id]);
      for (const p of ps) await move(d, p.piece_id, "sold", { status: "sold", location: null, ref_type: "order", ref_id: id, user });
    }
    await d.q("update orders set status=$2, closed_at=case when $2 in ('delivered','cancelled') then now() else closed_at end where id=$1", [id, to]);
    await audit(d, user, `حالة أوردر ${o.number}: ${to}`, "order", id, { from: o.status, to });
  }).catch((e) => fail(`/orders/${id}`, e.message));
  done(`/orders/${id}`, "اتحدث");
}

/** Refused order coming back: each piece is scanned into the factory again. */
export async function returnPiece(orderId: number, raw: string): Promise<ScanResult> {
  const user = await requireUser("partner", "factory");
  return tx(async (d) => {
    const o = await d.one<{ status: string; is_exchange: boolean; exchange_of: number | null }>("select status, is_exchange, exchange_of from orders where id=$1", [orderId]);
    const p = await getPiece(d, raw);
    if (!o || !p) return { ok: false, msg: "الكود مش موجود" };
    const factory = (await d.one<{ id: number }>("select id from locations where code='factory'"))!.id;
    // 1) refused order: its own pieces come back
    const own = await d.one<{ returned: boolean }>("select returned from order_pieces where order_id=$1 and piece_id=$2", [orderId, p.id]);
    if (own && o.status === "refused") {
      if (own.returned) return { ok: false, msg: "اتسجلت قبل كده" };
      await d.q("update order_pieces set returned=true where order_id=$1 and piece_id=$2", [orderId, p.id]);
      await move(d, p.id, "returned", { to: factory, status: "in_stock", ref_type: "order", ref_id: orderId, user });
      const left = (await d.one<{ n: number }>("select count(*)::int as n from order_pieces where order_id=$1 and not returned", [orderId]))!.n;
      if (!left) await d.q("update orders set status='returned', closed_at=now() where id=$1", [orderId]);
      return { ok: true, msg: left ? `رجعت. فاضل ${left}` : "كل القطع رجعت المخزن", row: { code: p.code, title: `${p.model_name} · ${p.color}`, sub: "رجعت المصنع" } };
    }
    // 2) exchange order: the customer's old piece comes back
    if (o.is_exchange && o.exchange_of) {
      const old = await d.one<{ returned: boolean; price: number; factory_price: number }>("select returned, price, factory_price from order_pieces where order_id=$1 and piece_id=$2", [o.exchange_of, p.id]);
      if (!old) return { ok: false, msg: `${p.code} مش من الأوردر الأصلي` };
      if (old.returned) return { ok: false, msg: "اتسجلت قبل كده" };
      await d.q("update order_pieces set returned=true where order_id=$1 and piece_id=$2", [o.exchange_of, p.id]);
      await move(d, p.id, "exchange_return", { to: factory, status: "in_stock", ref_type: "order", ref_id: orderId, user });
      await addProfit(d, { source: "exchange", ref_type: "order", ref_id: orderId, revenue: -old.price, cost: -old.factory_price, note: `رجوع ${p.code} في استبدال أونلاين` });
      return { ok: true, msg: "القطعة القديمة رجعت المخزن", row: { code: p.code, title: `${p.model_name} · ${p.color}`, sub: "قطعة الاستبدال القديمة" } };
    }
    return { ok: false, msg: `${p.code} مش تبع الأوردر ده` };
  });
}
