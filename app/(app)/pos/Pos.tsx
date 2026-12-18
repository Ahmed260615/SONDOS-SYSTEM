"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Scanner } from "@/components/Scanner";
import { Icon } from "@/components/icons";
import { approvalStatus, completeSale, customerLookup, posLookup, requestDiscount, type CartPiece } from "./actions";

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US");
const METHODS = [["cash", "كاش"], ["card", "فيزا"], ["instapay", "إنستاباي"], ["vodafone", "فودافون كاش"]];

export function Pos({ codes }: { codes: { code: string; percent: number }[] }) {
  const [cart, setCart] = useState<CartPiece[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [credit, setCredit] = useState(0);
  const [useCredit, setUseCredit] = useState(false);
  const [method, setMethod] = useState("cash");
  const [dCode, setDCode] = useState("");
  const [dMode, setDMode] = useState<"none" | "code" | "ask">("none");
  const [askAmount, setAskAmount] = useState("");
  const [askReason, setAskReason] = useState("");
  const [approval, setApproval] = useState<{ id: number; status: string; amount: number } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const subtotal = cart.reduce((s, p) => s + p.price, 0);
  const pc = codes.find((c) => c.code.toUpperCase() === dCode.trim().toUpperCase());
  const discount = dMode === "code" && pc ? (subtotal * pc.percent) / 100 : approval?.status === "approved" ? Math.min(approval.amount, subtotal) : 0;
  const creditUse = useCredit ? Math.min(credit, subtotal - discount) : 0;
  const total = subtotal - discount - creditUse;

  useEffect(() => {
    if (!approval || approval.status !== "pending") return;
    const t = setInterval(async () => {
      const s = await approvalStatus(approval.id);
      if (s && s.status !== "pending") setApproval({ id: approval.id, status: s.status, amount: s.amount });
    }, 3000);
    return () => clearInterval(t);
  }, [approval]);

  function onCode(code: string) {
    start(async () => {
      const r = await posLookup(code);
      if (!r.ok) return setMsg({ ok: false, text: r.msg });
      if (cart.some((c) => c.code === r.piece.code)) return setMsg({ ok: false, text: "القطعة دي في الفاتورة خلاص" });
      setCart((c) => [...c, r.piece]);
      setMsg({ ok: true, text: `${r.piece.title} · ${fmt(r.piece.price)} ج.م` });
      if (approval) setApproval(null); // cart changed: approval no longer matches
    });
  }

  async function lookupPhone() {
    if (phone.trim().length < 8) return;
    const c = await customerLookup(phone);
    if (c) { setName(c.name ?? ""); setCredit(Number(c.credit)); } else setCredit(0);
  }

  function ask() {
    start(async () => {
      const r = await requestDiscount(cart.map((c) => c.code), Number(askAmount), askReason);
      if (!r.ok) return setMsg({ ok: false, text: r.msg });
      setApproval({ id: r.id, status: "pending", amount: Number(askAmount) });
    });
  }

  function finish() {
    start(async () => {
      const r = await completeSale({
        codes: cart.map((c) => c.code), phone, name, method,
        discountCode: dMode === "code" && pc ? pc.code : undefined,
        approvalId: approval?.status === "approved" ? approval.id : undefined,
        useCredit,
      });
      if (!r.ok) return setMsg({ ok: false, text: r.msg });
      router.push(`/sales/${r.id}?new=1`);
    });
  }

  const blocked = pending || !cart.length || (dMode === "ask" && approval?.status === "pending");
  return (
    <div className="pos">
      <div className="stack">
        <Scanner onCode={onCode} busy={pending} compact />
        {msg && <div className={"alert " + (msg.ok ? "ok" : "bad")} style={{ margin: 0 }}>{msg.text}</div>}
        <div className="list">
          {cart.length === 0 && <div className="empty">امسح أول قطعة أو اكتب الكود</div>}
          {cart.map((p) => (
            <div className="item flash" key={p.code}>
              <div>
                <div className="t">{p.title} {p.second && <span className="badge warn">سكند</span>}</div>
                <div className="s">{p.sub} · <span className="mono">{p.code}</span></div>
              </div>
              <div className="row">
                <span className="num" style={{ fontSize: 17 }}>{fmt(p.price)}</span>
                <button className="btn ghost sm" onClick={() => { setCart((c) => c.filter((x) => x.code !== p.code)); setApproval(null); }} aria-label="شيل">×</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card stack pay">
        <div className="between">
          <span className="muted">المطلوب{cart.length > 0 && ` · ${cart.length} قطعة`}</span>
          <span className="num" style={{ fontSize: 34 }}>{fmt(total)} <small className="small muted">ج.م</small></span>
        </div>
        {(discount > 0 || creditUse > 0) && (
          <div className="stack" style={{ gap: 2 }}>
            <div className="between small"><span className="muted">الإجمالي</span><span className="num">{fmt(subtotal)}</span></div>
            {discount > 0 && <div className="between small"><span className="muted">خصم</span><span className="num">− {fmt(discount)}</span></div>}
            {creditUse > 0 && <div className="between small"><span className="muted">من رصيد العميل</span><span className="num">− {fmt(creditUse)}</span></div>}
          </div>
        )}

        <div className="seg">
          {METHODS.map(([k, l]) => (
            <button key={k} className={"btn " + (method === k ? "" : "ghost")} onClick={() => setMethod(k)}>{l}</button>
          ))}
        </div>

        <details className="fold">
          <summary>بيانات العميل <span className="muted small">اختياري</span></summary>
          <div className="grid g2" style={{ marginTop: 10 }}>
            <label className="f"><span>موبايل العميل</span><input className="input" dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={lookupPhone} placeholder="01xxxxxxxxx" /></label>
            <label className="f"><span>الاسم</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          </div>
          {credit > 0 && (
            <label className="row small" style={{ marginTop: 8 }}><input type="checkbox" checked={useCredit} onChange={(e) => setUseCredit(e.target.checked)} /> استخدم رصيد العميل ({fmt(credit)} ج.م)</label>
          )}
        </details>

        <details className="fold" open={dMode !== "none"}>
          <summary>خصم {discount > 0 && <span className="badge ok">− {fmt(discount)}</span>}</summary>
          <div className="row wrap small" style={{ marginTop: 10 }}>
            <button className={"btn sm " + (dMode === "none" ? "" : "ghost")} onClick={() => setDMode("none")}>من غير</button>
            <button className={"btn sm " + (dMode === "code" ? "" : "ghost")} onClick={() => setDMode("code")}>كود حملة</button>
            <button className={"btn sm " + (dMode === "ask" ? "" : "ghost")} onClick={() => setDMode("ask")} disabled={!cart.length}>طلب موافقة</button>
          </div>
          {dMode === "code" && (
            <div style={{ marginTop: 10 }}>
              <input className="input mono" value={dCode} onChange={(e) => setDCode(e.target.value)} placeholder="EID20" />
              {dCode && <div className="small" style={{ marginTop: 4, color: pc ? "var(--olive-deep)" : "var(--danger)" }}>{pc ? `خصم ${pc.percent}%` : "الكود ده مش موجود"}</div>}
            </div>
          )}
          {dMode === "ask" && (
            <div className="stack" style={{ marginTop: 10 }}>
              {!approval && (
                <>
                  <div className="grid g2">
                    <input className="input" type="number" placeholder="قيمة الخصم ج.م" value={askAmount} onChange={(e) => setAskAmount(e.target.value)} />
                    <input className="input" placeholder="السبب" value={askReason} onChange={(e) => setAskReason(e.target.value)} />
                  </div>
                  <button className="btn ghost" onClick={ask} disabled={pending || !askAmount}>ابعت للمسؤول</button>
                </>
              )}
              {approval?.status === "pending" && <div className="note warn">مستني موافقة المسؤول على خصم {fmt(approval.amount)} ج.م…</div>}
              {approval?.status === "approved" && <div className="note">المسؤول وافق على خصم {fmt(approval.amount)} ج.م</div>}
              {approval?.status === "rejected" && <div className="note bad">المسؤول رفض الخصم</div>}
            </div>
          )}
        </details>

        <button className="btn block lg" onClick={finish} disabled={blocked}>
          <Icon name="check" /> تأكيد البيع{cart.length > 0 && ` · ${fmt(total)} ج.م`}
        </button>
      </div>
    </div>
  );
}
