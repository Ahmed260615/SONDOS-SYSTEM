import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/core";
import { PageHead } from "@/components/ui";
import { Exchange } from "./Exchange";

export default async function ExchangePage() {
  await requireUser("partner", "cashier");
  const s = await getSettings();
  return (
    <>
      <PageHead kicker="الستور" title="استبدال" sub="السيستم بيتأكد إن القطعة اتباعت من الستور ولسه في مدة الاستبدال. من غير كود مفيش استبدال." />
      <Exchange hours={s.exchange_hours} />
    </>
  );
}
