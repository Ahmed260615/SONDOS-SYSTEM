"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { tx, money } from "@/lib/db";
import { audit, getSettings } from "@/lib/core";
import { createApproval } from "@/lib/approvals";
import { done, fail } from "@/lib/flash";

const list = (s: FormDataEntryValue | null) =>
  String(s ?? "").split(/[,،\n]/).map((x) => x.trim()).filter(Boolean);

export async function createModel(fd: FormData) {
  const user = await requireUser("partner");
  const code = String(fd.get("code") ?? "").trim().toUpperCase();
  const name = String(fd.get("name") ?? "").trim();
  const factory = Number(fd.get("factory_price"));
  const colors = list(fd.get("colors"));
  const sizes = list(fd.get("sizes")).map((s) => s.toUpperCase());
  if (!/^[A-Z0-9-]{2,12}$/.test(code)) fail("/models/new", "كود الموديل لازم يكون حروف إنجليزي وأرقام (زي DR012)");
  if (!name || !(factory > 0) || !colors.length || !sizes.length) fail("/models/new", "كمّل كل البيانات: الاسم وسعر المصنع والألوان والمقاسات");
  const s = await getSettings();
  let id = 0;
  try {
    id = await tx(async (d) => {
      const m = (await d.one<{ id: number }>(
        "insert into models (code, name, category, factory_price, notes) values ($1,$2,$3,$4,$5) returning id",
        [code, name, String(fd.get("category") ?? "") || null, money(factory), String(fd.get("notes") ?? "") || null],
      ))!;
      for (const ch of ["store", "online", "wholesale"] as const) {
        const manual = Number(fd.get(`price_${ch}`));
        const price = manual > 0 ? manual : Math.ceil((factory * (1 + s.markup[ch] / 100)) / 5) * 5;
        await d.q("insert into prices (model_id, channel, price) values ($1,$2,$3)", [m.id, ch, money(price)]);
      }
      let ci = 0;
      for (const c of colors) {
        ci++;
        for (const z of sizes)
          await d.q("insert into variants (model_id, color, size, sku) values ($1,$2,$3,$4)", [m.id, c, z, `${code}-${String(ci).padStart(2, "0")}-${z}`]);
      }
      await audit(d, user, "أضاف موديل", "model", m.id, { code, name, factory, colors, sizes });
      return m.id;
    });
  } catch (e: any) {
    fail("/models/new", String(e.message).includes("unique") ? "الكود ده مستخدم قبل كده" : e.message);
  }
  done(`/models/${id}`, "الموديل اتضاف");
}

export async function updatePrices(fd: FormData) {
  const user = await requireUser("partner");
  const id = Number(fd.get("id"));
  await tx(async (d) => {
    const before = await d.q("select channel, price from prices where model_id=$1", [id]);
    for (const ch of ["store", "online", "wholesale"]) {
      const v = Number(fd.get(`price_${ch}`));
      if (v > 0) await d.q("update prices set price=$3 where model_id=$1 and channel=$2", [id, ch, money(v)]);
    }
    await d.q("update models set name=$2, category=$3, active=$4 where id=$1", [id, String(fd.get("name")), String(fd.get("category") ?? "") || null, fd.get("active") === "on"]);
    await audit(d, user, "عدّل أسعار البيع / بيانات موديل", "model", id, { before, store: fd.get("price_store"), online: fd.get("price_online"), wholesale: fd.get("price_wholesale") });
  });
  revalidatePath(`/models/${id}`);
  done(`/models/${id}`, "اتحفظ");
}

export async function requestFactoryPrice(fd: FormData) {
  const user = await requireUser("partner");
  const id = Number(fd.get("id"));
  const price = Number(fd.get("factory_price"));
  if (!(price > 0)) fail(`/models/${id}`, "اكتب سعر صحيح");
  await tx(async (d) => {
    const m = (await d.one<{ name: string; code: string; factory_price: number }>("select name, code, factory_price from models where id=$1", [id]))!;
    if (await d.one("select 1 from approvals where kind='factory_price' and status='pending' and (payload->>'model_id')::int=$1", [id]))
      throw new Error("في طلب تغيير سعر لنفس الموديل لسه مستني موافقة");
    await createApproval(d, user, "factory_price", `سعر المصنع لـ ${m.name} (${m.code}): ${m.factory_price} ← ${price}`, {
      model_id: id, old_price: m.factory_price, new_price: money(price),
    });
  }).catch((e) => fail(`/models/${id}`, e.message));
  done(`/models/${id}`, "اتبعت طلب لموافقة التلاتة شركاء");
}

export async function addVariants(fd: FormData) {
  const user = await requireUser("partner");
  const id = Number(fd.get("id"));
  const colors = list(fd.get("colors"));
  const sizes = list(fd.get("sizes")).map((s) => s.toUpperCase());
  await tx(async (d) => {
    const m = (await d.one<{ code: string }>("select code from models where id=$1", [id]))!;
    const existing = await d.q<{ color: string; size: string }>("select color, size from variants where model_id=$1", [id]);
    const allColors = [...new Set([...existing.map((e) => e.color), ...colors])];
    const allSizes = [...new Set([...existing.map((e) => e.size), ...sizes])];
    for (const c of colors.length ? colors : allColors)
      for (const z of sizes.length ? sizes : allSizes) {
        const ci = allColors.indexOf(c) + 1;
        await d.q("insert into variants (model_id, color, size, sku) values ($1,$2,$3,$4) on conflict do nothing", [id, c, z, `${m.code}-${String(ci).padStart(2, "0")}-${z}`]);
      }
    await audit(d, user, "أضاف ألوان / مقاسات", "model", id, { colors, sizes });
  });
  done(`/models/${id}`, "اتضافوا");
}
