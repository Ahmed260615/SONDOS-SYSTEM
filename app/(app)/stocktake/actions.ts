"use server";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { audit, getPiece } from "@/lib/core";
import { createApproval } from "@/lib/approvals";
import { done, fail } from "@/lib/flash";
import type { ScanResult } from "@/components/ScanSession";

export async function openStocktake(fd: FormData) {
  const user = await requireUser("partner", "factory", "cashier");
  const loc = String(fd.get("location"));
  const id = await tx(async (d) => {
    const s = (await d.one<{ id: number }>("insert into stocktakes (location_id, created_by) values ((select id from locations where code=$1),$2) returning id", [loc, user.id]))!;
    await audit(d, user, "بدأ جرد", "stocktake", s.id, { loc });
    return s.id;
  });
  done(`/stocktake/${id}`, "اعمل سكان لكل قطعة على الرفوف");
}

export async function scanCount(id: number, raw: string): Promise<ScanResult> {
  await requireUser("partner", "factory", "cashier");
  return tx(async (d) => {
    const st = await d.one<{ status: string; location_id: number }>("select status, location_id from stocktakes where id=$1", [id]);
    if (st?.status !== "open") return { ok: false, msg: "الجرد اتقفل" };
    const p = await getPiece(d, raw);
    if (!p) return { ok: false, msg: "كود مش متسجل! حط القطعة على جنب" };
    await d.q("insert into stocktake_scans (stocktake_id, piece_id) values ($1,$2) on conflict do nothing", [id, p.id]);
    const here = p.status === "in_stock" && p.location_id === st.location_id;
    return { ok: true, msg: here ? `تمام ${p.code}` : `⚠ ${p.code} السيستم شايفها: ${p.location_name ?? "—"} / ${p.status}`, row: { code: p.code, title: `${p.model_name} · ${p.color} · ${p.size}`, sub: here ? undefined : "مش المفروض تكون هنا", tone: here ? "ok" : "bad" } };
  });
}

export async function closeStocktake(fd: FormData) {
  const user = await requireUser("partner", "factory", "cashier");
  const id = Number(fd.get("id"));
  await tx(async (d) => {
    const st = (await d.one<{ location_id: number; status: string }>("select location_id, status from stocktakes where id=$1", [id]))!;
    if (st.status !== "open") throw new Error("اتقفل خلاص");
    const missing = await d.q<{ id: number; code: string }>(
      "select p.id, p.code from pieces p where p.status='in_stock' and p.location_id=$1 and p.id not in (select piece_id from stocktake_scans where stocktake_id=$2)", [st.location_id, id]);
    const extra = await d.q<{ code: string }>(
      "select p.code from stocktake_scans s join pieces p on p.id=s.piece_id where s.stocktake_id=$1 and not (p.status='in_stock' and p.location_id=$2)", [id, st.location_id]);
    await d.q("update stocktakes set result=$2::jsonb where id=$1", [id, JSON.stringify({ missing: missing.map((m) => m.code), extra: extra.map((e) => e.code) })]);
    if (!missing.length) {
      await d.q("update stocktakes set status='closed', closed_at=now() where id=$1", [id]);
      await audit(d, user, "قفل جرد من غير عجز", "stocktake", id, { extra: extra.length });
    } else {
      await createApproval(d, user, "stocktake_close", `تسوية جرد #${id}: ${missing.length} قطعة ناقصة هتتسجل مفقودة (${missing.slice(0, 5).map((m) => m.code).join("، ")}${missing.length > 5 ? "…" : ""})`, { stocktake_id: id, missing: missing.map((m) => m.id) });
    }
  }).catch((e) => fail(`/stocktake/${id}`, e.message));
  done(`/stocktake/${id}`, "اتقفل. لو في عجز، اتبعت للمسؤول يعتمد التسوية.");
}
