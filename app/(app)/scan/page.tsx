import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/ui";
import { ScanLookup } from "./ScanLookup";

export default async function ScanPage() {
  await requireUser();
  return (
    <div style={{ maxWidth: 520, margin: "0 auto" }}>
      <PageHead kicker="أي قطعة" title="سكان قطعة" sub="اعرف القطعة دي إيه، هي فين، وحصلها إيه من ساعة ما اتعملت" />
      <ScanLookup />
    </div>
  );
}
