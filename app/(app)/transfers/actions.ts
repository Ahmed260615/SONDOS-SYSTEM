"use server";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { audit, getPiece, move } from "@/lib/core";
import { done, fail } from "@/lib/flash";
import type { ScanResult } from "@/components/ScanSession";

export async function newTransfer(fd: FormData) {
  const user = await requireUser("partner", "factory", "cashier");
  const dir = String(fd.get("dir"));
  const [from, to] = dir === "store_factory" ? ["store", "factory"] : ["factory", "store"];
  const id = await tx(async (d) => {
    const t = (await d.one<{ id: number }>(
      `insert into transfers (from_location, to_location, note, created_by)
       values ((select id from locations where code=$1), (select id from locations where code=$2), $3, $4) returning id`,
      [from, to, String(fd.get("note") ?? "") || null, user.id],
    ))!;
    await audit(d, user, "فتح تحويل", "transfer", t.id, { from, to });
    return t.id;
  });
  done(`/transfers/${id}`, "اعمل سكان للقطع اللي خارجة");
}

export async function addToTransfer(id: number, raw: string): Promise<ScanResult> {
  const user = await requireUser("partner", "factory", "cashier");
  return tx(async (d) => {
    const t = await d.one<{ status: string; from_location: number }>("select status, from_location from transfers where id=$1", [id]);
    if (!t || t.status !== "draft") return { ok: false, msg: "التحويل ده اتقفل" };
    const p = await getPiece(d, raw);
    if (!p) return { ok: false, msg: "الكود مش موجود" };
    if (p.status !== "in_stock" || p.location_id !== t.from_location) return { ok: false, msg: `${p.code} مش متاحة في المكان ده (${p.location_name ?? "—"} · ${p.status})` };
    await d.q("insert into transfer_items (transfer_id, piece_id) values ($1,$2) on conflict do nothing", [id, p.id]);
    await move(d, p.id, "transfer_out", { from: p.location_id, status: "in_transit", location: null, ref_type: "transfer", ref_id: id, user });
    return { ok: true, msg: `اتضافت ${p.code}`, row: { code: p.code, title: `${p.model_name} · ${p.color}`, sub: `مقاس ${p.size}` } };
  });
}

export async function sendTransfer(fd: FormData) {
  const user = await requireUser("partner", "factory", "cashier");
  const id = Number(fd.get("id"));
  await tx(async (d) => {
    const n = (await d.one<{ n: number }>("select count(*)::int as n from transfer_items where transfer_id=$1", [id]))!.n;
    if (!n) throw new Error("مفيش قطع في التحويل");
    await d.q("update transfers set status='in_transit', created_at=now() where id=$1 and status='draft'", [id]);
    await audit(d, user, "بعت تحويل", "transfer", id, { pieces: n });
  }).catch((e) => fail(`/transfers/${id}`, e.message));
  done(`/transfers/${id}`, "التحويل خرج. المكان التاني لازم يستلمه بالسكان.");
}

export async function receivePiece(id: number, raw: string): Promise<ScanResult> {
  const user = await requireUser("partner", "factory", "cashier");
  return tx(async (d) => {
    const t = await d.one<{ status: string; to_location: number }>("select status, to_location from transfers where id=$1", [id]);
    if (!t || t.status !== "in_transit") return { ok: false, msg: "التحويل ده مش في الطريق" };
    const p = await getPiece(d, raw);
    if (!p) return { ok: false, msg: "الكود مش موجود" };
    const it = await d.one<{ received: boolean }>("select received from transfer_items where transfer_id=$1 and piece_id=$2", [id, p.id]);
    if (!it) return { ok: false, msg: `${p.code} مش في التحويل ده. حطها على جنب وبلّغ الشركاء.` };
    if (it.received) return { ok: false, msg: `${p.code} اتسجلت قبل كده` };
    await d.q("update transfer_items set received=true where transfer_id=$1 and piece_id=$2", [id, p.id]);
    await move(d, p.id, "transfer_in", { to: t.to_location, status: "in_stock", ref_type: "transfer", ref_id: id, user });
    return { ok: true, msg: `استلمت ${p.code}`, row: { code: p.code, title: `${p.model_name} · ${p.color}`, sub: `مقاس ${p.size}` } };
  });
}

export async function closeReceiving(fd: FormData) {
  const user = await requireUser("partner", "factory", "cashier");
  const id = Number(fd.get("id"));
  await tx(async (d) => {
    const r = (await d.one<{ total: number; got: number }>("select count(*)::int as total, count(*) filter (where received)::int as got from transfer_items where transfer_id=$1", [id]))!;
    const status = r.got === r.total ? "received" : "received_with_diff";
    await d.q("update transfers set status=$2, received_by=$3, received_at=now() where id=$1", [id, status, user.id]);
    await audit(d, user, status === "received" ? "استلم تحويل كامل" : "استلم تحويل بعجز", "transfer", id, { sent: r.total, received: r.got, missing: r.total - r.got });
  });
  done(`/transfers/${id}`, "اتقفل الاستلام");
}
