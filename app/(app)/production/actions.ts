"use server";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { audit, getPiece, move, nextPieceCodes } from "@/lib/core";
import { createApproval } from "@/lib/approvals";
import { done, fail } from "@/lib/flash";
import type { ScanResult } from "@/components/ScanSession";

export async function createBatch(fd: FormData) {
  const user = await requireUser("partner", "factory");
  const kind = fd.get("kind") === "opening" ? "opening" : "production";
  const loc = String(fd.get("location") ?? "factory");
  const lines: { variant: number; qty: number }[] = [];
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("qty_") && Number(v) > 0) lines.push({ variant: Number(k.slice(4)), qty: Math.min(Number(v), 1000) });
  }
  if (!lines.length) fail("/production/new", "اكتب كمية لموديل واحد على الأقل");
  if (kind === "production" && loc !== "factory") fail("/production/new", "الإنتاج الجديد بيتسجل في المصنع بس");
  const id = await tx(async (d) => {
    const l = (await d.one<{ id: number }>("select id from locations where code=$1", [loc]))!;
    const b = (await d.one<{ id: number }>(
      "insert into batches (kind, location_id, note, created_by) values ($1,$2,$3,$4) returning id",
      [kind, l.id, String(fd.get("note") ?? "") || null, user.id],
    ))!;
    let total = 0;
    for (const line of lines) {
      const fp = (await d.one<{ factory_price: number }>("select m.factory_price from variants v join models m on m.id=v.model_id where v.id=$1", [line.variant]))!;
      const codes = await nextPieceCodes(d, line.qty);
      for (const code of codes) {
        await d.q("insert into pieces (code, variant_id, batch_id, factory_price, location_id, status) values ($1,$2,$3,$4,$5,'labelled')", [code, line.variant, b.id, fp.factory_price, l.id]);
      }
      total += line.qty;
    }
    await audit(d, user, kind === "opening" ? "سجّل جرد افتتاحي" : "سجّل دفعة إنتاج", "batch", b.id, { total, location: loc });
    return b.id;
  });
  done(`/production/${id}`, "اتسجلت. اطبع الليبلز والزقها، وبعدين اعمل سكان لكل قطعة.");
}

export async function confirmPiece(batchId: number, raw: string): Promise<ScanResult> {
  const user = await requireUser("partner", "factory", "cashier");
  return tx(async (d) => {
    const p = await getPiece(d, raw);
    if (!p) return { ok: false, msg: "الكود ده مش موجود على السيستم" };
    const b = await d.one<{ id: number }>("select id from pieces where id=$1 and batch_id=$2", [p.id, batchId]);
    if (!b) return { ok: false, msg: `${p.code} مش من الدفعة دي` };
    if (p.status !== "labelled") return { ok: false, msg: `${p.code} اتعملها سكان قبل كده` };
    await move(d, p.id, "labelled", { to: p.location_id, status: "in_stock", ref_type: "batch", ref_id: batchId, user });
    return { ok: true, msg: `تمام: ${p.model_name} · ${p.color} · ${p.size}`, row: { code: p.code, title: `${p.model_name} · ${p.color}`, sub: `مقاس ${p.size}` } };
  });
}

export async function requestOpeningApproval(fd: FormData) {
  const user = await requireUser("partner", "factory");
  const id = Number(fd.get("id"));
  await tx(async (d) => {
    const left = (await d.one<{ n: number }>("select count(*)::int as n from pieces where batch_id=$1 and status='labelled'", [id]))!.n;
    if (left > 0) throw new Error(`لسه في ${left} قطعة ما اتعملهاش سكان`);
    if (await d.one("select 1 from approvals where kind='opening_stock' and status='pending' and (payload->>'batch_id')::int=$1", [id])) throw new Error("الطلب متبعت خلاص");
    const n = (await d.one<{ n: number; v: number }>("select count(*)::int as n, sum(factory_price) as v from pieces where batch_id=$1", [id]))!;
    await createApproval(d, user, "opening_stock", `اعتماد الجرد الافتتاحي #${id}: ${n.n} قطعة بقيمة مصنع ${Math.round(n.v)} ج.م`, { batch_id: id });
  }).catch((e) => fail(`/production/${id}`, e.message));
  done(`/production/${id}`, "اتبعت لموافقة المسؤولين");
}
