"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import {
  isApp, nativeCall, getPrefs, setPrefs, printLabels, printReceipt, sendTo, drawLabel, drawReceipt, escpos, tspl,
  type LabelData, type ReceiptData, type Printer, type PrinterPrefs,
} from "@/lib/native";

function useApp() {
  const [app, setApp] = useState(false);
  useEffect(() => setApp(isApp()), []);
  return app;
}

/** Prints thermal labels straight to the Bluetooth label printer (app only). */
export function AppLabelPrint({ labels }: { labels: LabelData[] }) {
  const app = useApp();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  if (!app) return null;
  async function go() {
    setBusy(true); setMsg("");
    try {
      await printLabels(labels, (n) => setMsg(`اتطبع ${n} من ${labels.length}`));
      setMsg(`اتطبع ${labels.length} ليبل ✓`);
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  }
  return (
    <>
      <button className="btn" onClick={go} disabled={busy || !labels.length}><Icon name="print" />{busy ? "بيطبع…" : "اطبع على طابعة الليبل"}</button>
      {msg && <span className="small">{msg}</span>}
    </>
  );
}

/** Receipt: in the app goes to the Bluetooth receipt printer, else window.print(). */
export function ReceiptPrint({ data }: { data: ReceiptData }) {
  const app = useApp();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!app) return window.print();
    setBusy(true); setMsg("");
    try { await printReceipt(data); setMsg("اتطبع ✓"); } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  }
  return (
    <>
      <button className="btn" onClick={go} disabled={busy}><Icon name="print" />{busy ? "بيطبع…" : "اطبع الإيصال"}</button>
      {msg && <span className="small" style={{ alignSelf: "center" }}>{msg}</span>}
    </>
  );
}

/** Link shown in the menu only inside the app. */
export function AppOnly({ children }: { children: React.ReactNode }) {
  return useApp() ? <>{children}</> : null;
}

const SAMPLE_LABEL: LabelData = { brand: "سندس", code: "SND-TEST01", name: "تجربة طباعة", color: "زيتي", size: "M", url: "https://example.com/p/SND-TEST01" };
const SAMPLE_RECEIPT: ReceiptData = {
  brand: "سندس", number: "تجربة", date: new Date().toLocaleString("ar-EG"),
  lines: [{ name: "قطعة تجربة · زيتي · M", code: "SND-TEST01", price: "1٬000 ج" }],
  totals: [{ label: "المدفوع", value: "1٬000 ج", big: true }],
  footer: ["لو الكلام ده باين ومظبوط، الطابعة جاهزة"],
};

export function PrinterSettings() {
  const app = useApp();
  const [prefs, setP] = useState<PrinterPrefs>({ labelLang: "tspl", labelFlip: false });
  const [devices, setDevices] = useState<Printer[] | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { if (isApp()) setP(getPrefs()); }, []);
  if (!app) return <div className="alert">الصفحة دي بتشتغل من تطبيق الأندرويد بس.</div>;

  const save = (p: PrinterPrefs) => { setP(p); setPrefs(p); };
  async function load() {
    setMsg("");
    try { setDevices(await nativeCall<Printer[]>("listPrinters")); }
    catch (e: any) { setMsg(e.message); }
  }
  async function test(kind: "label" | "receipt") {
    const p = prefs[kind];
    if (!p) return setMsg("اختار الطابعة الأول");
    setMsg("بيطبع…");
    try {
      const bytes = kind === "receipt"
        ? escpos(await drawReceipt(SAMPLE_RECEIPT))
        : prefs.labelLang === "tspl" ? tspl([await drawLabel(SAMPLE_LABEL)], 50, 30, prefs.labelFlip) : escpos(await drawLabel(SAMPLE_LABEL), 0);
      await sendTo(p, bytes);
      setMsg("اتبعت للطابعة ✓");
    } catch (e: any) { setMsg(e.message); }
  }
  const pick = (kind: "label" | "receipt") => (
    <select className="input" value={prefs[kind]?.address ?? ""} onChange={(e) => {
      const d = devices?.find((x) => x.address === e.target.value);
      save({ ...prefs, [kind]: d });
    }}>
      <option value="">{prefs[kind] ? prefs[kind]!.name : "— اختار —"}</option>
      {devices?.map((d) => <option key={d.address} value={d.address}>{d.name} ({d.address.slice(-5)})</option>)}
    </select>
  );

  return (
    <div className="stack">
      <div className="card">
        <p className="small muted" style={{ marginTop: 0 }}>
          الأول اعمل Pair للطابعة من إعدادات البلوتوث في الموبايل، وبعدين ارجع هنا ودوس "هات الطابعات".
        </p>
        <button className="btn ghost" onClick={load}>هات الطابعات</button>
        {devices && !devices.length && <p className="small">مفيش طابعات متوصلة بالموبايل.</p>}
      </div>
      <div className="card form">
        <h3 style={{ margin: 0 }}>طابعة الإيصالات (58 مم)</h3>
        {pick("receipt")}
        <button className="btn ghost" onClick={() => test("receipt")}>اطبع إيصال تجربة</button>
      </div>
      <div className="card form">
        <h3 style={{ margin: 0 }}>طابعة الليبل (50×30 مم)</h3>
        {pick("label")}
        <label className="small">لغة الطابعة
          <select className="input" value={prefs.labelLang} onChange={(e) => save({ ...prefs, labelLang: e.target.value as any })}>
            <option value="tspl">TSPL (أغلب طابعات الليبل)</option>
            <option value="escpos">ESC/POS</option>
          </select>
        </label>
        <label className="row small"><input type="checkbox" checked={prefs.labelFlip} onChange={(e) => save({ ...prefs, labelFlip: e.target.checked })} /> اقلب الليبل (لو طالع بالمقلوب)</label>
        <button className="btn ghost" onClick={() => test("label")}>اطبع ليبل تجربة</button>
      </div>
      {msg && <div className="alert">{msg}</div>}
      <button className="btn ghost block" onClick={() => nativeCall("openSetup").catch(() => {})}>غيّر عنوان السيستم في التطبيق</button>
    </div>
  );
}
