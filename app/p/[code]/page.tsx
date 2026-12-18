import { db } from "@/lib/db";
import { getPiece, getSettings } from "@/lib/core";

export const metadata = { title: "تأكيد المنتج" };

/** Public page a customer sees when scanning the QR with their own phone. */
export default async function Verify({ params }: { params: Promise<{ code: string }> }) {
  const code = decodeURIComponent((await params).code);
  const s = await getSettings();
  const p = await getPiece(await db(), code);
  return (
    <main className="auth">
      <div className="box" style={{ textAlign: "center", maxWidth: 400 }}>
        <div className="mark">{s.brand.name}</div>
        <p className="sub" style={{ marginTop: 8 }}>{s.brand.tagline}</p>
        {p && p.status !== "labelled" ? (
          <div className="card" style={{ marginTop: 28, textAlign: "start" }}>
            <div className="row" style={{ color: "var(--olive-deep)", fontWeight: 700 }}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.7 2.5L16 9.5" /></svg>
              منتج أصلي من {s.brand.name}
            </div>
            <hr className="divider" />
            <div className="h2" style={{ fontFamily: "var(--head)", fontSize: 20 }}>{p.model_name}</div>
            <div className="muted">{p.color} · مقاس {p.size}</div>
            <div className="mono muted" style={{ marginTop: 10 }}>{p.code}</div>
          </div>
        ) : (
          <div className="card" style={{ marginTop: 28 }}>
            <div style={{ color: "var(--danger)", fontWeight: 700 }}>الكود ده مش متسجل عندنا</div>
            <p className="sub small">لو اشتريت القطعة دي على إنها من {s.brand.name}، كلمنا.</p>
          </div>
        )}
      </div>
    </main>
  );
}
