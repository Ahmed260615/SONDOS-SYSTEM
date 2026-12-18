import { requireUser } from "@/lib/auth";
import { db, q } from "@/lib/db";
import { getPiece, STATUS_NAMES } from "@/lib/core";
import { dt, egp } from "@/lib/format";
import { PageHead, Badge, Flash, Stat, Empty, STATUS_TONE } from "@/components/ui";
import { requestLost, requestSecond } from "./actions";

const KIND: Record<string, string> = {
  labelled: "اتأكدت بالسكان ودخلت المخزن", transfer_out: "خرجت في تحويل", transfer_in: "اتستلمت في تحويل", sold: "اتباعت", reserved: "اتحجزت لأوردر",
  unreserved: "اتفك حجزها", shipped: "اتسلمت لشركة الشحن", returned: "رجعت من الشحن", exchange_return: "رجعت في استبدال", sold_wholesale: "اتباعت جملة",
  lost: "اتسجلت مفقودة", found: "اتلقت", second: "اتحولت سكند", sale_cancelled: "فاتورتها اتلغت",
};

export default async function PiecePage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const user = await requireUser();
  const code = decodeURIComponent((await params).code);
  const p = await getPiece(await db(), code);
  if (!p) return <><PageHead title="مش لاقيين القطعة" sub={code} /><Empty>الكود ده مش متسجل على السيستم. لو القطعة عندك فعلاً، بلّغ الشركاء فوراً.</Empty></>;
  const hist = await q(`select mv.*, u.name as by, fl.name as fname, tl.name as tname from movements mv left join users u on u.id=mv.user_id
    left join locations fl on fl.id=mv.from_location left join locations tl on tl.id=mv.to_location where piece_id=$1 order by mv.id desc`, [p.id]);
  const created = (await q("select p.created_at, b.kind, b.id as batch from pieces p left join batches b on b.id=p.batch_id where p.id=$1", [p.id]))[0];
  const showMoney = user.role === "partner";
  return (
    <>
      <PageHead kicker={p.code} title={`${p.model_name}`} sub={`${p.color} · مقاس ${p.size} · ${p.sku}`}>
        <Badge tone={STATUS_TONE[p.status]}>{STATUS_NAMES[p.status]}</Badge>
        {p.grade === "second" && <Badge tone="warn">سكند</Badge>}
      </PageHead>
      <Flash sp={await searchParams} />
      <div className="grid g4">
        <Stat label="المكان" value={p.location_name ?? "—"} />
        <Stat label="سعر الستور" value={egp(p.grade === "second" ? p.second_price : p.store_price)} unit="ج.م" />
        <Stat label="سعر الأونلاين" value={egp(p.grade === "second" ? p.second_price : p.online_price)} unit="ج.م" />
        {showMoney && <Stat label="سعر المصنع للقطعة دي" value={egp(p.factory_price)} unit="ج.م" />}
      </div>
      <div className="section grid g2" style={{ alignItems: "start" }}>
        <div>
          <h2>رحلة القطعة</h2>
          <div className="list">
            {hist.map((h) => (
              <div className="item" key={h.id}>
                <div><div className="t">{KIND[h.kind] ?? h.kind}{h.tname ? ` · ${h.tname}` : ""}</div><div className="s">{h.by ?? "—"}{h.note ? ` · ${h.note}` : ""}{h.ref_type ? ` · ${h.ref_type} #${h.ref_id}` : ""}</div></div>
                <span className="small muted">{dt(h.created_at)}</span>
              </div>
            ))}
            <div className="item"><div className="t">اتطبع الليبل ({created.kind === "opening" ? "جرد افتتاحي" : "إنتاج"} #{created.batch})</div><span className="small muted">{dt(created.created_at)}</span></div>
          </div>
        </div>
        {p.status === "in_stock" && (
          <div className="stack">
            <details className="card">
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>القطعة فيها عيب؟ حوّلها سكند</summary>
              <form action={requestSecond} className="form" style={{ marginTop: 12 }}>
                <input type="hidden" name="code" value={p.code} />
                <label className="f"><span>سعر السكند (أقل حاجة سعر المصنع)</span><input className="input" name="price" type="number" step="0.01" required /></label>
                <label className="f"><span>العيب</span><input className="input" name="reason" required /></label>
                <button className="btn ghost">ابعت للموافقة</button>
              </form>
            </details>
            <details className="card">
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>تسجيلها مفقودة</summary>
              <form action={requestLost} className="form" style={{ marginTop: 12 }}>
                <input type="hidden" name="code" value={p.code} />
                <label className="f"><span>إيه اللي حصل</span><input className="input" name="reason" required /></label>
                <button className="btn danger">ابعت للموافقة</button>
              </form>
            </details>
          </div>
        )}
      </div>
    </>
  );
}
