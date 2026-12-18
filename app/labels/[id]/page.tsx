import QRCode from "qrcode";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { getSettings } from "@/lib/core";
import { PrintButton } from "./print";
import { AppLabelPrint } from "@/components/NativePrint";

export default async function Labels({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ format?: string; only?: string }> }) {
  await requireUser("partner", "factory");
  const id = Number((await params).id);
  const { format, only } = await searchParams;
  const s = await getSettings();
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const pieces = await q(`select p.code, m.name, m.code as mcode, v.color, v.size from pieces p join variants v on v.id=p.variant_id join models m on m.id=v.model_id
    where p.batch_id=$1 ${only === "pending" ? "and p.status='labelled'" : ""} order by p.id`, [id]);
  const qrs = await Promise.all(pieces.map((p) => QRCode.toString(`${base}/p/${p.code}`, { type: "svg", margin: 0, errorCorrectionLevel: "M" })));
  const a4 = format === "a4";
  return (
    <main className={a4 ? "labels a4" : "labels thermal"}>
      <style>{`
        body { background: #fff; }
        .bar { padding: 14px 20px; display: flex; gap: 12px; align-items: center; border-bottom: 1px solid #ddd; font-size: 14px; }
        .lbl { display: grid; grid-template-columns: 22mm 1fr; gap: 2mm; align-items: center; padding: 2mm; overflow: hidden; color: #000; }
        .lbl svg { width: 22mm; height: 22mm; display: block; }
        .lbl .b { font-family: var(--head); font-weight: 700; font-size: 8pt; line-height: 1.1; }
        .lbl .c { font-family: var(--mono); font-size: 7.5pt; font-weight: 700; direction: ltr; text-align: right; margin-top: 1mm; }
        .lbl .m { font-size: 7pt; line-height: 1.25; margin-top: .5mm; }
        .thermal .lbl { width: 50mm; height: 30mm; page-break-after: always; border: 1px dashed #ccc; margin: 4mm auto; }
        .a4 .sheet { display: grid; grid-template-columns: repeat(4, 50mm); grid-auto-rows: 30mm; gap: 0; justify-content: center; padding: 8mm 0; }
        .a4 .lbl { border: 1px dashed #ccc; }
        @media print {
          .bar { display: none; }
          .thermal .lbl { border: 0; margin: 0; }
          .a4 .lbl { border-color: #eee; }
          @page { ${a4 ? "size: A4; margin: 8mm;" : "size: 50mm 30mm; margin: 0;"} }
        }
      `}</style>
      <div className="bar">
        {!a4 && <AppLabelPrint labels={pieces.map((p) => ({ brand: s.brand.name, code: p.code, name: p.name, color: p.color, size: p.size, url: `${base}/p/${p.code}` }))} />}
        <PrintButton />
        <span>{pieces.length} ليبل · {a4 ? "شيت A4 (4×9) للطباعة على ورق ستيكر" : "ليبل حراري 50×30 مم"}</span>
      </div>
      <div className="sheet">
        {pieces.map((p, i) => (
          <div className="lbl" key={p.code}>
            <div dangerouslySetInnerHTML={{ __html: qrs[i] }} />
            <div>
              <div className="b">{s.brand.name}</div>
              <div className="c">{p.code}</div>
              <div className="m">{p.name}<br />{p.color} · {p.size}</div>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
