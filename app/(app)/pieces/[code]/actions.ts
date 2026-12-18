"use server";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { createApproval } from "@/lib/approvals";
import { getPiece } from "@/lib/core";
import { done, fail } from "@/lib/flash";

export async function requestSecond(fd: FormData) {
  const user = await requireUser("partner", "factory", "cashier");
  const code = String(fd.get("code"));
  const price = Number(fd.get("price"));
  const back = `/pieces/${code}`;
  await tx(async (d) => {
    const p = await getPiece(d, code);
    if (!p || p.status !== "in_stock") throw new Error("القطعة لازم تكون متاحة في المخزن");
    if (!(price >= p.factory_price)) throw new Error(`سعر السكند مينفعش يقل عن سعر المصنع (${p.factory_price})`);
    await createApproval(d, user, "mark_second", `${p.code} (${p.model_name} · ${p.color} · ${p.size}) تبقى سكند بسعر ${price}: ${fd.get("reason") || ""}`, { piece_id: p.id, second_price: price });
  }).catch((e) => fail(back, e.message));
  done(back, "اتبعت للمسؤول");
}

export async function requestLost(fd: FormData) {
  const user = await requireUser("partner", "factory", "cashier");
  const code = String(fd.get("code"));
  const back = `/pieces/${code}`;
  await tx(async (d) => {
    const p = await getPiece(d, code);
    if (!p || p.status === "sold" || p.status === "lost") throw new Error("مينفعش");
    await createApproval(d, user, "stock_adjust", `${p.code} (${p.model_name}) تتسجل مفقودة: ${fd.get("reason") || ""}`, { piece_id: p.id, action: "lost", note: String(fd.get("reason") ?? "") });
  }).catch((e) => fail(back, e.message));
  done(back, "اتبعت للمسؤول");
}
