import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/ui";
import { PrinterSettings } from "@/components/NativePrint";

export default async function Printers() {
  await requireUser();
  return (
    <>
      <PageHead title="الطابعات" />
      <PrinterSettings />
    </>
  );
}
