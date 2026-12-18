import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/core";
import { PageHead } from "@/components/ui";
import { Pos } from "./Pos";

export default async function PosPage() {
  await requireUser("partner", "cashier");
  const s = await getSettings();
  const today = new Date().toISOString().slice(0, 10);
  const codes = s.discount_policy.codes.filter((c) => (!c.from || c.from <= today) && (!c.to || c.to >= today)).map((c) => ({ code: c.code, percent: c.percent }));
  return (
    <>
      <PageHead kicker="الستور" title="الكاشير" sub="سكان ← فاتورة ← دفع. أي خصم خارج السياسة بيحتاج موافقة الشريك." />
      <Pos codes={codes} />
    </>
  );
}
