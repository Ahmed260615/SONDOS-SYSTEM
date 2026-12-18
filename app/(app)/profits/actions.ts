"use server";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { createApproval } from "@/lib/approvals";
import { monthOf } from "@/lib/core";
import { monthSummary } from "@/lib/profit";
import { done, fail } from "@/lib/flash";

export async function requestClose(fd: FormData) {
  const user = await requireUser("partner");
  const month = String(fd.get("month"));
  const back = `/profits?month=${month}`;
  if (month >= monthOf()) fail(back, "الشهر لسه ما خلصش. التقفيل بيكون بعد نهاية الشهر.");
  const s = await monthSummary(month);
  await tx(async (d) => {
    if (await d.one("select 1 from month_closes where month=$1", [month])) throw new Error("الشهر ده متبعت للتقفيل أو اتقفل");
    const a = await createApproval(d, user, "month_close",
      `تقفيل ${month}: مبيعات محصّلة ${Math.round(s.total.revenue)} ج.م · صافي ربح ${Math.round(s.total.profit)} ج.م`, { month });
    await d.q("insert into month_closes (month, status, summary, approval_id) values ($1,'pending',$2::jsonb,$3)", [month, JSON.stringify(s), a]);
  }).catch((e) => fail(back, e.message));
  done(back, "اتبعت لموافقة كل المسؤولين");
}
