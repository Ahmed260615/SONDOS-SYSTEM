"use server";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { createApproval } from "@/lib/approvals";
import { done, fail } from "@/lib/flash";

export async function requestCancel(fd: FormData) {
  const user = await requireUser("partner", "cashier");
  const id = Number(fd.get("id"));
  const reason = String(fd.get("reason") ?? "").trim();
  if (!reason) fail(`/sales/${id}`, "اكتب سبب الإلغاء");
  await tx(async (d) => {
    const s = (await d.one<{ number: string; total: number; status: string }>("select number, total, status from sales where id=$1", [id]))!;
    if (s.status !== "done") throw new Error("الفاتورة ملغية خلاص");
    if (await d.one("select 1 from approvals where kind='cancel_sale' and status='pending' and (payload->>'sale_id')::int=$1", [id])) throw new Error("في طلب إلغاء متبعت");
    await createApproval(d, user, "cancel_sale", `إلغاء فاتورة ${s.number} (${s.total} ج.م): ${reason}`, { sale_id: id, reason });
  }).catch((e) => fail(`/sales/${id}`, e.message));
  done(`/sales/${id}`, "اتبعت طلب الإلغاء للمسؤول");
}
