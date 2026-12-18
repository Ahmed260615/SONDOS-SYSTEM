"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Scanner } from "@/components/Scanner";
import { checkNew, checkOld, doExchange } from "./actions";

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US");
type Old = { code: string; title: string; price: number; sale: string; hoursLeft: number };
type New = { code: string; title: string; price: number };

export function Exchange({ hours }: { hours: number }) {
  const [old, setOld] = useState<Old | null>(null);
  const [nw, setNw] = useState<New | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [settle, setSettle] = useState<"cash_back" | "credit">("credit");
  const [phone, setPhone] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const diff = old && nw ? nw.price - old.price : 0;

  function onCode(code: string) {
    start(async () => {
      if (!old) {
        const r = await checkOld(code);
        if (!r.ok) return setMsg({ ok: false, text: r.msg });
        setOld(r); setMsg({ ok: true, text: `فاتورة ${r.sale} · فاضل ${r.hoursLeft} ساعة على مدة الاستبدال` });
      } else {
        const r = await checkNew(code);
        if (!r.ok) return setMsg({ ok: false, text: r.msg });
        setNw(r); setMsg(null);
      }
    });
  }
  function confirm() {
    start(async () => {
      const r = await doExchange({ oldCode: old!.code, newCode: nw!.code, settlement: diff > 0 ? "paid" : diff < 0 ? settle : "none", phone });
      if (!r.ok) return setMsg({ ok: false, text: r.msg });
      router.push(`/sales/${r.saleId}?ok=${encodeURIComponent("الاستبدال اتسجل")}`);
    });
  }

  return (
    <div className="grid g2" style={{ alignItems: "start" }}>
      <div className="stack">
        <div className="note">{!old ? `١. اعمل سكان للقطعة اللي العميل راجعها (خلال ${hours} ساعة، والتيكت والكود سليمين)` : !nw ? "٢. اعمل سكان للقطعة الجديدة اللي هياخدها" : "٣. راجع الفرق وأكّد"}</div>
        {(!old || !nw) && <Scanner onCode={onCode} busy={pending} />}
        {msg && <div className={"alert " + (msg.ok ? "ok" : "bad")} style={{ margin: 0 }}>{msg.text}</div>}
      </div>
      <div className="card stack">
        <div className="item" style={{ padding: 0, border: 0 }}>
          <div><div className="s">راجعة</div><div className="t">{old?.title ?? "—"}</div>{old && <div className="mono s">{old.code}</div>}</div>
          <div className="num" style={{ fontSize: 18 }}>{old ? fmt(old.price) : ""}</div>
        </div>
        <hr className="divider" style={{ margin: 0 }} />
        <div className="item" style={{ padding: 0, border: 0 }}>
          <div><div className="s">جديدة</div><div className="t">{nw?.title ?? "—"}</div>{nw && <div className="mono s">{nw.code}</div>}</div>
          <div className="num" style={{ fontSize: 18 }}>{nw ? fmt(nw.price) : ""}</div>
        </div>
        {old && nw && (
          <>
            <hr className="divider" style={{ margin: 0 }} />
            <div className="between"><b>{diff > 0 ? "العميل يدفع" : diff < 0 ? "للعميل" : "مفيش فرق"}</b><span className="num" style={{ fontSize: 26 }}>{fmt(Math.abs(diff))}</span></div>
            {diff < 0 && (
              <div className="stack">
                <div className="row">
                  <button className={"btn sm " + (settle === "credit" ? "" : "ghost")} onClick={() => setSettle("credit")}>رصيد في الستور</button>
                  <button className={"btn sm " + (settle === "cash_back" ? "" : "ghost")} onClick={() => setSettle("cash_back")}>فرق كاش</button>
                </div>
                {settle === "credit" && <input className="input" dir="ltr" placeholder="موبايل العميل (لو مش متسجل)" value={phone} onChange={(e) => setPhone(e.target.value)} />}
              </div>
            )}
            <button className="btn block" onClick={confirm} disabled={pending}>تأكيد الاستبدال</button>
          </>
        )}
        {(old || nw) && <button className="btn ghost sm" onClick={() => { setOld(null); setNw(null); setMsg(null); }}>ابدأ من الأول</button>}
      </div>
    </div>
  );
}
