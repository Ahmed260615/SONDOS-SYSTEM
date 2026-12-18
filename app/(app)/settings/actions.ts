"use server";
import { requireUser, hashPassword } from "@/lib/auth";
import { tx } from "@/lib/db";
import { audit, getSettings, setSetting } from "@/lib/core";
import { createApproval } from "@/lib/approvals";
import { done, fail } from "@/lib/flash";

export async function saveGeneral(fd: FormData) {
  const user = await requireUser("partner");
  await tx(async (d) => {
    const s = await getSettings(d);
    const next = {
      brand: { name: String(fd.get("brand_name") || s.brand.name), tagline: String(fd.get("tagline") ?? s.brand.tagline) },
      markup: { store: Number(fd.get("m_store")), online: Number(fd.get("m_online")), wholesale: Number(fd.get("m_wholesale")) },
      exchange_hours: Number(fd.get("exchange_hours")) || 48,
      courier: { name: String(fd.get("courier_name") || s.courier.name), default_cost: Number(fd.get("courier_cost")) || 0 },
    };
    for (const [k, v] of Object.entries(next)) await setSetting(d, k as any, v);
    await audit(d, user, "عدّل الإعدادات", "settings", undefined, { before: { brand: s.brand, markup: s.markup, exchange_hours: s.exchange_hours, courier: s.courier }, after: next });
  });
  done("/settings", "اتحفظ");
}

export async function proposePolicy(fd: FormData) {
  const user = await requireUser("partner");
  const codes = String(fd.get("codes") ?? "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [code, percent, from, to] = l.split(/[\s,،]+/);
    return { code: code.toUpperCase(), percent: Number(percent), from: from ?? "", to: to ?? "" };
  });
  if (codes.some((c) => !c.code || !(c.percent > 0 && c.percent <= 90))) fail("/settings", "كل سطر: الكود، النسبة، من تاريخ، لتاريخ");
  await tx((d) => createApproval(d, user, "discount_policy", "سياسة خصومات جديدة: " + (codes.map((c) => `${c.code} ${c.percent}%`).join("، ") || "من غير أكواد"), { policy: { codes } }));
  done("/settings", "السياسة الجديدة اتبعتت لموافقة كل المسؤولين");
}

export async function addUser(fd: FormData) {
  const user = await requireUser("partner");
  if (!user.is_admin) fail("/settings", "إضافة المستخدمين للأدمن بس");
  const username = String(fd.get("username") ?? "").trim().toLowerCase();
  const pw = String(fd.get("password") ?? "");
  if (!/^[a-z0-9._-]{3,}$/.test(username) || pw.length < 6) fail("/settings", "اسم المستخدم إنجليزي (3 حروف+) وكلمة السر 6 حروف على الأقل");
  await tx(async (d) => {
    const role = String(fd.get("role"));
    const u = (await d.one<{ id: number }>(
      "insert into users (name, username, pass_hash, role, is_approver, partner_share) values ($1,$2,$3,$4,$5,$6) returning id",
      [String(fd.get("name")), username, hashPassword(pw), role, fd.get("is_approver") === "on" && role === "partner", role === "partner" ? Number(fd.get("share")) || 0 : 0],
    ))!;
    await audit(d, user, "أضاف مستخدم", "user", u.id, { username, role });
  }).catch((e) => fail("/settings", String(e.message).includes("unique") ? "اسم المستخدم موجود" : e.message));
  done("/settings", "المستخدم اتضاف");
}

export async function updateUser(fd: FormData) {
  const user = await requireUser("partner");
  if (!user.is_admin) fail("/settings", "للأدمن بس");
  const id = Number(fd.get("id"));
  await tx(async (d) => {
    const pw = String(fd.get("password") ?? "");
    await d.q("update users set active=$2, is_approver=$3 where id=$1", [id, fd.get("active") === "on", fd.get("is_approver") === "on"]);
    if (pw) await d.q("update users set pass_hash=$2 where id=$1", [id, hashPassword(pw)]);
    await audit(d, user, "عدّل مستخدم", "user", id, { active: fd.get("active") === "on", approver: fd.get("is_approver") === "on", password_changed: !!pw });
  });
  done("/settings", "اتحفظ");
}
