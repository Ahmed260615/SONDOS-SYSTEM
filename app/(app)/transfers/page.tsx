import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { monthOf } from "@/lib/core";
import { dt, monthName } from "@/lib/format";
import { PageHead, Badge, Empty, Flash, Stat } from "@/components/ui";
import { newTransfer } from "./actions";
import { RETURN_REASONS, TRANSFER_STATUS } from "@/lib/transfers";


export default async function Transfers({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const user = await requireUser("partner", "factory", "cashier");
  const side = user.role === "factory" ? "factory" : user.role === "cashier" ? "store" : null;
  const m = monthOf();
  const rows = await q(`select t.*, f.code as fcode, f.name as fname, tl.code as tcode, tl.name as tname,
      (select count(*)::int from transfer_items where transfer_id=t.id) as n,
      (select count(*)::int from transfer_items where transfer_id=t.id and received) as got
    from transfers t join locations f on f.id=t.from_location join locations tl on tl.id=t.to_location
    where t.status <> 'cancelled' or t.created_at > now() - interval '3 days'
    order by (t.status in ('draft','in_transit')) desc, t.id desc limit 100`);
  const sum = (await one(`select count(*) filter (where f.code='factory')::int as out_factory, count(*) filter (where f.code='store')::int as back_factory
    from transfer_items ti join transfers t on t.id=ti.transfer_id join locations f on f.id=t.from_location
    where t.status not in ('draft','cancelled') and to_char(coalesce(t.sent_at, t.created_at) at time zone 'Africa/Cairo','YYYY-MM')=$1`, [m]))!;
  const live = (await one(`select
      (select count(*)::int from pieces where status='in_transit' and id in (select piece_id from transfer_items ti join transfers t on t.id=ti.transfer_id where t.status='in_transit')) as on_road,
      (select count(*)::int from transfer_items ti join transfers t on t.id=ti.transfer_id join pieces p on p.id=ti.piece_id
         where t.status='received_with_diff' and not ti.received and p.status='in_transit') as missing`))!;

  const waiting = side ? rows.filter((t) => t.status === "in_transit" && t.tcode === side) : [];
  const rest = rows.filter((t) => !waiting.includes(t));
  return (
    <>
      <PageHead title="التحويلات" kicker="بين المصنع والستور" />
      <Flash sp={await searchParams} />

      {waiting.length > 0 && (
        <div className="section" style={{ marginTop: 0 }}>
          <h2>مستني استلامك</h2>
          <div className="list">
            {waiting.map((t) => (
              <Link className="item" key={t.id} href={`/transfers/${t.id}`} style={{ background: "var(--warn-tint)" }}>
                <div><div className="t">{t.n} قطعة جاية من {t.fname}</div><div className="s">تحويل #{t.id} · خرج {dt(t.sent_at ?? t.created_at)}</div></div>
                <span className="btn sm">استلم بالسكان</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {user.role === "factory" && (
        <form action={newTransfer} className="card between wrap" style={{ marginBottom: 18 }}>
          <div><b>تبعت بضاعة للستور؟</b><div className="small muted">افتح تحويل واعمل سكان لكل قطعة خارجة</div></div>
          <button className="btn">تحويل جديد للستور</button>
        </form>
      )}
      {user.role === "cashier" && (
        <details className="card fold" style={{ marginBottom: 18 }}>
          <summary>رجّع بضاعة للمصنع</summary>
          <form action={newTransfer} className="form" style={{ marginTop: 12 }}>
            <label className="f"><span>السبب</span>
              <select className="input" name="reason" required defaultValue="">
                <option value="" disabled>اختار السبب</option>
                {RETURN_REASONS.map((r) => <option key={r}>{r}</option>)}
              </select>
            </label>
            <label className="f"><span>ملاحظة</span><input className="input" name="note" placeholder="اختياري، ولازمة لو السبب تاني" /></label>
            <button className="btn">افتح مرتجع</button>
          </form>
        </details>
      )}

      <div className="grid g4" style={{ marginBottom: 18 }}>
        <Stat label={`خرج للستور · ${monthName(m)}`} value={sum.out_factory} hint="قطعة" />
        <Stat label={`رجع للمصنع · ${monthName(m)}`} value={sum.back_factory} hint="قطعة" />
        <Stat label="في الطريق دلوقتي" value={live.on_road} hint="قطعة" />
        <Stat label="ناقص ومش متلاقي" value={live.missing} hint={live.missing ? "مستني قرار المسؤول" : "مفيش"} />
      </div>

      <div className="list">
        {rest.length === 0 && !waiting.length && <Empty>مفيش تحويلات لسه</Empty>}
        {rest.map((t) => (
          <Link className="item" key={t.id} href={`/transfers/${t.id}`}>
            <div>
              <div className="t">{t.fcode === "store" ? "مرتجع " : ""}#{t.id} · {t.fname} ← {t.tname}</div>
              <div className="s">
                {dt(t.sent_at ?? t.created_at)}
                {t.status === "draft" ? ` · ${t.n} قطعة لحد دلوقتي` : t.status === "cancelled" ? "" : ` · خرج ${t.n} · وصل ${t.got}`}
                {t.reason ? ` · ${t.reason}` : ""}
              </div>
            </div>
            <Badge tone={TRANSFER_STATUS[t.status][1]}>{TRANSFER_STATUS[t.status][0]}</Badge>
          </Link>
        ))}
      </div>
    </>
  );
}
