import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { getSettings, ORDER_STATUS } from "@/lib/core";
import { dt, egp } from "@/lib/format";
import { PageHead, Flash, Stat, Badge, Empty, STATUS_TONE } from "@/components/ui";
import { Icon } from "@/components/icons";
import { bulkStatus, createManifest, settle } from "./actions";

export default async function Shipping({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string; manifest?: string }> }) {
  await requireUser("partner", "factory");
  const sp = await searchParams;
  const s = await getSettings();
  const ready = await q("select o.*, (select count(*)::int from order_pieces where order_id=o.id) as n from orders o where status='ready' order by id");
  const out = await q("select o.*, m.number as manifest from orders o join manifests m on m.id=o.manifest_id where o.status='with_courier' order by o.shipped_at");
  const unsettled = await q(`select o.*, case when o.status='delivered' and o.payment='cod' then o.subtotal-o.discount+o.shipping_fee else 0 end - o.courier_cost as net
    from orders o where o.status in ('delivered','refused','returned') and o.settlement_id is null and o.manifest_id is not null order by o.id`);
  const owed = unsettled.reduce((t, o) => t + o.net, 0);
  const onRoad = out.filter((o) => o.payment === "cod").reduce((t, o) => t + o.subtotal - o.discount + o.shipping_fee, 0);
  const stats = (await q(`select count(*) filter (where status='refused' or status='returned')::int as refused, count(*) filter (where status in ('delivered','refused','returned'))::int as closed
    from orders where shipped_at > now() - interval '30 days'`))[0];
  const late = out.filter((o) => Date.now() - new Date(o.shipped_at).getTime() > 5 * 86400000);
  return (
    <>
      <PageHead kicker="الأونلاين" title="الشحن والتحصيل" sub="تسليم بالكشف، متابعة الحالات، وتسوية فلوس الكاش عند الاستلام مع شركة الشحن" />
      <Flash sp={sp} />
      {sp.manifest && <div className="alert ok"><Link href={`/manifest/${sp.manifest}`} target="_blank" className="row"><Icon name="print" /> افتح كشف التسليم واطبعه</Link></div>}
      <div className="grid g4">
        <Stat label="مستحق من شركة الشحن" value={egp(owed)} unit="ج.م" hint={`${unsettled.length} أوردر مستني تسوية`} />
        <Stat label="فلوس لسه مع المناديب" value={egp(onRoad)} unit="ج.م" hint={`${out.length} أوردر في الطريق`} />
        <Stat label="نسبة المرفوض (30 يوم)" value={stats.closed ? Math.round((stats.refused / stats.closed) * 100) + "%" : "—"} hint="لو عالية: راجع تأكيد الأوردرات والإعلانات" />
        <Stat label="متأخر أكتر من 5 أيام" value={late.length} />
      </div>

      <div className="section grid g2" style={{ alignItems: "start" }}>
        <form action={createManifest} className="card stack">
          <h2>جاهز للتسليم للمندوب</h2>
          {ready.length === 0 ? <Empty>مفيش أوردرات جاهزة</Empty> : (
            <>
              <div className="list">
                {ready.map((o) => (
                  <label className="item" key={o.id} style={{ cursor: "pointer" }}>
                    <div className="row"><input type="checkbox" name="order" value={o.id} defaultChecked /><div><div className="t mono">{o.number}</div><div className="s">{o.customer_name} · {o.governorate} · {o.n} قطعة</div></div></div>
                    <span className="num">{egp(o.payment === "cod" ? o.subtotal - o.discount + o.shipping_fee : 0)}</span>
                  </label>
                ))}
              </div>
              <div className="row"><input className="input" name="courier" defaultValue={s.courier.name} /><button className="btn">اعمل كشف تسليم</button></div>
            </>
          )}
        </form>
        <form action={bulkStatus} className="card stack">
          <h2>تحديث من شيت شركة الشحن</h2>
          <p className="sub small">الزق السطور من الشيت أو الواتساب: رقم الأوردر وجنبه "اتسلم" أو "مرفوض".</p>
          <textarea className="input mono" name="sheet" placeholder={"O-000012 اتسلم\nO-000015 مرفوض"} style={{ minHeight: 120 }} />
          <div><button className="btn ghost">حدّث الحالات</button></div>
        </form>
      </div>

      <div className="section">
        <h2>مع المناديب <Badge tone="warn">{out.length}</Badge></h2>
        <div className="list">
          {out.length === 0 && <Empty>مفيش</Empty>}
          {out.map((o) => (
            <Link className="item" key={o.id} href={`/orders/${o.id}`}>
              <div><div className="t"><span className="mono">{o.number}</span> · {o.customer_name}</div><div className="s">كشف {o.manifest} · {dt(o.shipped_at)} · {o.governorate}</div></div>
              <div className="end"><span className="num">{egp(o.payment === "cod" ? o.subtotal - o.discount + o.shipping_fee : 0)}</span>{late.includes(o) && <div><Badge tone="bad">متأخر</Badge></div>}</div>
            </Link>
          ))}
        </div>
      </div>

      <form action={settle} className="section card stack">
        <div className="between wrap"><h2 style={{ margin: 0 }}>تسوية مع شركة الشحن</h2><span className="small muted">صافي = المحصّل − تكلفة الشحن. المرفوض بيتخصم تكلفته.</span></div>
        {unsettled.length === 0 ? <Empty>مفيش حاجة مستنية تسوية</Empty> : (
          <>
            <div className="table-wrap">
              <table className="t">
                <thead><tr><th></th><th>الأوردر</th><th>الحالة</th><th className="r">محصّل</th><th className="r">تكلفة الشحن</th><th className="r">الصافي</th></tr></thead>
                <tbody>
                  {unsettled.map((o) => (
                    <tr key={o.id}>
                      <td><input type="checkbox" name="order" value={o.id} defaultChecked /></td>
                      <td className="mono">{o.number}</td>
                      <td><Badge tone={STATUS_TONE[o.status]}>{ORDER_STATUS[o.status]}</Badge></td>
                      <td className="r num">{egp(o.net + o.courier_cost)}</td>
                      <td className="r num">{egp(o.courier_cost)}</td>
                      <td className="r num">{egp(o.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid g2">
              <label className="f"><span>المبلغ اللي وصل فعلاً</span><input className="input" name="received" type="number" step="0.01" placeholder={egp(owed)} /></label>
              <label className="f"><span>ملاحظة (رقم التحويل مثلاً)</span><input className="input" name="note" /></label>
            </div>
            <div><button className="btn">سجّل التسوية</button></div>
          </>
        )}
      </form>
    </>
  );
}
