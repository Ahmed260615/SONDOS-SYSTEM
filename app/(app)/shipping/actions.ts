"use server";
import { requireUser } from "@/lib/auth";
import { tx, money } from "@/lib/db";
import { addProfit, audit, move, pad } from "@/lib/core";
import { done, fail } from "@/lib/flash";
import type { Db } from "@/lib/db";

export async function createManifest(fd: FormData) {
  const user = await requireUser("partner", "factory");
  const ids = fd.getAll("order").map(Number).filter(Boolean);
  if (!ids.length) fail("/shipping", "اختار الأوردرات اللي هتتسلم للمندوب");
  const id = await tx(async (d) => {
    const m = (await d.one<{ id: number }>("insert into manifests (number, courier, created_by) values ('tmp',$1,$2) returning id", [String(fd.get("courier") || "شركة الشحن"), user.id]))!;
    await d.q("update manifests set number=$2 where id=$1", [m.id, `M-${pad(m.id, 5)}`]);
    for (const oid of ids) {
      const o = await d.one<{ status: string }>("select status from orders where id=$1", [oid]);
      if (o?.status !== "ready") throw new Error("في أوردر مش جاهز");
      await d.q("update orders set status='with_courier', manifest_id=$2, shipped_at=now() where id=$1", [oid, m.id]);
      const ps = await d.q<{ piece_id: number; location_id: number }>("select op.piece_id, p.location_id from order_pieces op join pieces p on p.id=op.piece_id where op.order_id=$1", [oid]);
      for (const p of ps) await move(d, p.piece_id, "shipped", { from: p.location_id, status: "with_courier", location: null, ref_type: "order", ref_id: oid, user });
    }
    await audit(d, user, "كشف تسليم لشركة الشحن", "manifest", m.id, { orders: ids.length });
    return m.id;
  }).catch((e) => fail("/shipping", e.message));
  done(`/shipping?manifest=${id}`, "الكشف اتعمل. اطبعه والمندوب يمضي عليه.");
}

/** Paste lines from the courier's sheet: "O-000012 اتسلم" / "O-000013 مرفوض" */
export async function bulkStatus(fd: FormData) {
  const user = await requireUser("partner", "factory");
  const text = String(fd.get("sheet") ?? "");
  let n = 0;
  const errors: string[] = [];
  await tx(async (d) => {
    for (const line of text.split(/\n/).map((l) => l.trim()).filter(Boolean)) {
      const num = line.match(/O-\d+/i)?.[0]?.toUpperCase();
      const to = /رفض|مرفوض|refus|return/i.test(line) ? "refused" : /سلم|deliver|done/i.test(line) ? "delivered" : null;
      if (!num || !to) { errors.push(line); continue; }
      const o = await d.one<{ id: number; status: string }>("select id, status from orders where number=$1", [num]);
      if (!o || o.status !== "with_courier") { errors.push(line); continue; }
      if (to === "delivered") {
        const ps = await d.q<{ piece_id: number }>("select piece_id from order_pieces where order_id=$1", [o.id]);
        for (const p of ps) await move(d, p.piece_id, "sold", { status: "sold", location: null, ref_type: "order", ref_id: o.id, user });
      }
      await d.q("update orders set status=$2, closed_at=case when $2='delivered' then now() else closed_at end where id=$1", [o.id, to]);
      n++;
    }
    await audit(d, user, "تحديث حالات من شيت الشحن", "orders", undefined, { updated: n, skipped: errors.length });
  });
  done("/shipping", `اتحدث ${n} أوردر` + (errors.length ? ` · ${errors.length} سطر ما اتفهمش أو الأوردر مش مع المندوب` : ""));
}

async function orderNet(d: Db, id: number) {
  const o = (await d.one<any>("select * from orders where id=$1", [id]))!;
  const collected = o.status === "delivered" && o.payment === "cod" ? o.subtotal - o.discount + o.shipping_fee : 0;
  return { o, net: money(collected - o.courier_cost) };
}

export async function settle(fd: FormData) {
  const user = await requireUser("partner", "factory");
  const ids = fd.getAll("order").map(Number).filter(Boolean);
  const received = Number(fd.get("received"));
  if (!ids.length) fail("/shipping", "اختار الأوردرات اللي اتسوّت");
  await tx(async (d) => {
    let expected = 0;
    const st = (await d.one<{ id: number }>("insert into settlements (amount, note, created_by) values (0,$1,$2) returning id", [String(fd.get("note") ?? "") || null, user.id]))!;
    for (const id of ids) {
      const { o, net } = await orderNet(d, id);
      if (!["delivered", "refused", "returned"].includes(o.status) || o.settlement_id) throw new Error(`${o.number} مينفعش يتسوّى`);
      expected += net;
      await d.q("update orders set settlement_id=$2 where id=$1", [id, st.id]);
      if (o.status === "delivered") {
        const cost = (await d.one<{ c: number }>("select coalesce(sum(factory_price),0) as c from order_pieces where order_id=$1", [id]))!.c;
        const revenue = o.is_exchange ? o.subtotal : o.subtotal - o.discount;
        await addProfit(d, { source: "online", ref_type: "order", ref_id: id, revenue, cost, note: o.number });
        if (o.shipping_fee !== o.courier_cost)
          await addProfit(d, { source: "online", ref_type: "order", ref_id: id, revenue: o.shipping_fee, cost: o.courier_cost, note: `فرق شحن ${o.number}` });
      } else {
        await addProfit(d, { source: "loss", ref_type: "order", ref_id: id, revenue: 0, cost: o.courier_cost, note: `شحن ضايع: ${o.number} مرفوض` });
      }
    }
    expected = money(expected);
    await d.q("update settlements set amount=$2 where id=$1", [st.id, Number.isFinite(received) && fd.get("received") !== "" ? received : expected]);
    await audit(d, user, "تسوية فلوس شركة الشحن", "settlement", st.id, { orders: ids.length, expected, received });
  }).catch((e) => fail("/shipping", e.message));
  done("/shipping", "التسوية اتسجلت والأرباح اتحسبت");
}
