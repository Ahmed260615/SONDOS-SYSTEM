"use server";
import { requireUser, type User } from "@/lib/auth";
import { tx, type Db } from "@/lib/db";
import { audit, getPiece, locationId, move, STATUS_NAMES } from "@/lib/core";
import { createApproval } from "@/lib/approvals";
import { done, fail } from "@/lib/flash";
import type { ScanResult } from "@/components/ScanSession";

/*
  Who does what:
  - المصنع: sends factory -> store, receives returns store -> factory.
  - الكاشير: sends returns store -> factory (with a reason), receives factory -> store.
  - المسؤول: sees everything and can cancel a transfer that hasn't left yet. Never sends or receives,
    so the one who sends is never the one who confirms what arrived.
*/

type T = { id: number; status: string; from_location: number; to_location: number; created_by: number; sent_by: number | null };

async function mySide(d: Db, user: User) {
  if (user.role === "factory") return locationId(d, "factory");
  if (user.role === "cashier") return locationId(d, "store");
  return null;
}
async function load(d: Db, id: number) {
  return d.one<T>("select id, status, from_location, to_location, created_by, sent_by from transfers where id=$1", [id]);
}
const row = (p: any) => ({ code: p.code, title: `${p.model_name} · ${p.color}`, sub: `مقاس ${p.size}` });

export async function newTransfer(fd: FormData) {
  const user = await requireUser("factory", "cashier");
  const reason = String(fd.get("reason") ?? "").trim();
  const note = String(fd.get("note") ?? "").trim();
  const isReturn = user.role === "cashier";
  if (isReturn && !reason) fail("/transfers", "اختار سبب رجوع البضاعة للمصنع");
  if (isReturn && reason === "سبب تاني" && !note) fail("/transfers", "اكتب السبب");
  const r = await tx(async (d) => {
    const from = (await mySide(d, user))!;
    const to = await locationId(d, isReturn ? "factory" : "store");
    // one open transfer per side at a time: carry on with it instead of opening empty ones
    const open = await d.one<{ id: number }>("select id from transfers where from_location=$1 and status='draft' order by id limit 1", [from]);
    if (open) return { id: open.id, existing: true };
    const t = (await d.one<{ id: number }>(
      "insert into transfers (from_location, to_location, reason, note, created_by) values ($1,$2,$3,$4,$5) returning id",
      [from, to, isReturn ? reason : null, note || null, user.id],
    ))!;
    await audit(d, user, isReturn ? "فتح مرتجع للمصنع" : "فتح تحويل للستور", "transfer", t.id, { reason: reason || undefined, note: note || undefined });
    return { id: t.id, existing: false };
  });
  done(`/transfers/${r.id}`, r.existing ? "فيه تحويل لسه ماخرجش، كمّل فيه" : "اعمل سكان لكل قطعة خارجة");
}

export async function addToTransfer(id: number, raw: string): Promise<ScanResult> {
  const user = await requireUser("factory", "cashier");
  return tx(async (d) => {
    const t = await load(d, id);
    if (!t || t.status !== "draft") return { ok: false, msg: "التحويل ده خرج خلاص، مينفعش تزوّد عليه" };
    if (t.from_location !== (await mySide(d, user))) return { ok: false, msg: "التحويل ده مش طالع من عندك" };
    const p = await getPiece(d, raw);
    if (!p) return { ok: false, msg: "الكود ده مش متسجل على السيستم" };
    const here = await d.one("select 1 from transfer_items where transfer_id=$1 and piece_id=$2", [id, p.id]);
    if (here) return { ok: false, msg: `${p.code} متسجلة في التحويل ده خلاص` };
    if (p.status === "labelled") return { ok: false, msg: `${p.code} ليبلها اتطبع بس لسه ما دخلتش المخزن` };
    if (p.status !== "in_stock" || p.location_id !== t.from_location) return { ok: false, msg: `${p.code} مش موجودة هنا (${p.location_name ?? "مش في مخزن"} · ${STATUS_NAMES[p.status] ?? p.status})` };
    await d.q("insert into transfer_items (transfer_id, piece_id) values ($1,$2)", [id, p.id]);
    await move(d, p.id, "transfer_out", { from: p.location_id, status: "in_transit", location: null, ref_type: "transfer", ref_id: id, user });
    return { ok: true, msg: `اتضافت ${p.code}`, row: row(p) };
  });
}

export async function removeFromTransfer(id: number, raw: string): Promise<ScanResult> {
  const user = await requireUser("factory", "cashier");
  return tx(async (d) => {
    const t = await load(d, id);
    if (!t || t.status !== "draft") return { ok: false, msg: "التحويل ده خرج خلاص" };
    if (t.from_location !== (await mySide(d, user))) return { ok: false, msg: "التحويل ده مش طالع من عندك" };
    const p = await getPiece(d, raw);
    const it = p && (await d.one("select 1 from transfer_items where transfer_id=$1 and piece_id=$2", [id, p.id]));
    if (!p || !it) return { ok: false, msg: "القطعة دي مش في التحويل" };
    await d.q("delete from transfer_items where transfer_id=$1 and piece_id=$2", [id, p.id]);
    await move(d, p.id, "transfer_undo", { to: t.from_location, status: "in_stock", ref_type: "transfer", ref_id: id, note: "اتشالت من التحويل قبل ما يخرج", user });
    await audit(d, user, "شال قطعة من تحويل", "transfer", id, { code: p.code });
    return { ok: true, msg: `اتشالت ${p.code} ورجعت المخزن` };
  });
}

export async function cancelTransfer(fd: FormData) {
  const user = await requireUser("partner", "factory", "cashier");
  const id = Number(fd.get("id"));
  const err = await tx(async (d) => {
    const t = await load(d, id);
    if (!t || t.status !== "draft") return "التحويل خرج خلاص، مينفعش يتلغي";
    if (user.role !== "partner" && t.from_location !== (await mySide(d, user))) return "التحويل ده مش طالع من عندك";
    const items = await d.q<{ piece_id: number }>("select piece_id from transfer_items where transfer_id=$1", [id]);
    for (const i of items) await move(d, i.piece_id, "transfer_undo", { to: t.from_location, status: "in_stock", ref_type: "transfer", ref_id: id, note: "التحويل اتلغى", user });
    await d.q("delete from transfer_items where transfer_id=$1", [id]);
    await d.q("update transfers set status='cancelled' where id=$1", [id]);
    await audit(d, user, "لغى تحويل قبل ما يخرج", "transfer", id, { pieces: items.length });
    return null;
  });
  if (err) fail(`/transfers/${id}`, err);
  done("/transfers", "التحويل اتلغى والقطع رجعت مكانها");
}

export async function sendTransfer(fd: FormData) {
  const user = await requireUser("factory", "cashier");
  const id = Number(fd.get("id"));
  const err = await tx(async (d) => {
    const t = await load(d, id);
    if (!t || t.status !== "draft") return "التحويل ده خرج خلاص";
    if (t.from_location !== (await mySide(d, user))) return "التحويل ده مش طالع من عندك";
    const n = (await d.one<{ n: number }>("select count(*)::int as n from transfer_items where transfer_id=$1", [id]))!.n;
    if (!n) return "اعمل سكان لقطعة واحدة على الأقل";
    await d.q("update transfers set status='in_transit', sent_by=$2, sent_at=now() where id=$1", [id, user.id]);
    await audit(d, user, "خرّج تحويل", "transfer", id, { pieces: n });
    return null;
  });
  if (err) fail(`/transfers/${id}`, err);
  done(`/transfers/${id}`, "التحويل خرج. هيتسجل في المخزن التاني لما يستلموه بالسكان.");
}

export async function receivePiece(id: number, raw: string): Promise<ScanResult> {
  const user = await requireUser("factory", "cashier");
  return tx(async (d) => {
    const t = await load(d, id);
    if (!t || !["in_transit", "received_with_diff"].includes(t.status)) return { ok: false, msg: "التحويل ده مش مستني استلام" };
    if (t.to_location !== (await mySide(d, user))) return { ok: false, msg: "الاستلام بيتعمل من المكان اللي البضاعة رايحاله" };
    if (t.sent_by === user.id) return { ok: false, msg: "اللي خرّج التحويل مينفعش هو اللي يستلمه" };
    const p = await getPiece(d, raw);
    if (!p) return { ok: false, msg: "الكود ده مش متسجل على السيستم" };
    const it = await d.one<{ received: boolean }>("select received from transfer_items where transfer_id=$1 and piece_id=$2", [id, p.id]);
    if (!it) return { ok: false, msg: `${p.code} مش في التحويل ده. حطها على جنب وبلّغ المسؤول.` };
    if (it.received) return { ok: false, msg: `${p.code} اتسجلت قبل كده` };
    if (p.status !== "in_transit") return { ok: false, msg: `${p.code} حالتها دلوقتي "${STATUS_NAMES[p.status] ?? p.status}". بلّغ المسؤول.` };
    await d.q("update transfer_items set received=true where transfer_id=$1 and piece_id=$2", [id, p.id]);
    await move(d, p.id, "transfer_in", { to: t.to_location, status: "in_stock", ref_type: "transfer", ref_id: id, user });
    if (t.status === "received_with_diff") {
      // a missing piece turned up after closing
      const left = (await d.one<{ n: number }>("select count(*)::int as n from transfer_items where transfer_id=$1 and not received", [id]))!.n;
      if (!left) await d.q("update transfers set status='received' where id=$1", [id]);
      await audit(d, user, "قطعة ناقصة اتلقت", "transfer", id, { code: p.code, still_missing: left });
    }
    return { ok: true, msg: `استلمت ${p.code}`, row: row(p) };
  });
}

export async function closeReceiving(fd: FormData) {
  const user = await requireUser("factory", "cashier");
  const id = Number(fd.get("id"));
  const note = String(fd.get("note") ?? "").trim();
  const err = await tx(async (d) => {
    const t = await load(d, id);
    if (!t || t.status !== "in_transit") return "التحويل ده مش مستني استلام";
    if (t.to_location !== (await mySide(d, user))) return "الاستلام بيتعمل من المكان اللي البضاعة رايحاله";
    const r = (await d.one<{ total: number; got: number }>("select count(*)::int as total, count(*) filter (where received)::int as got from transfer_items where transfer_id=$1", [id]))!;
    const missing = r.total - r.got;
    if (missing && !note) return `فيه ${missing} قطعة ناقصة: اكتب إيه اللي حصل قبل ما تقفل`;
    await d.q("update transfers set status=$2, received_by=$3, received_at=now(), receive_note=$4 where id=$1", [id, missing ? "received_with_diff" : "received", user.id, note || null]);
    await audit(d, user, missing ? "استلم تحويل بعجز" : "استلم تحويل كامل", "transfer", id, { sent: r.total, received: r.got, missing, note: note || undefined });
    if (missing) await createApproval(d, user, "transfer_shortage", `عجز ${missing} قطعة في تحويل #${id}: ${note}`, { transfer_id: id, missing });
    return null;
  });
  if (err) fail(`/transfers/${id}`, err);
  done(`/transfers/${id}`, "اتقفل الاستلام");
}
