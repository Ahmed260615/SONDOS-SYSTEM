import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { dt } from "@/lib/format";
import { PageHead, Empty } from "@/components/ui";

export default async function Audit({ searchParams }: { searchParams: Promise<{ u?: string; p?: string }> }) {
  await requireUser("partner");
  const sp = await searchParams;
  const page = Math.max(0, Number(sp.p) || 0);
  const users = await q("select id, name from users order by name");
  const rows = await q(`select a.*, u.name as user_name from audit_log a left join users u on u.id=a.user_id
    where ($1::int is null or a.user_id=$1) order by a.id desc limit 50 offset $2`, [sp.u ? Number(sp.u) : null, page * 50]);
  return (
    <>
      <PageHead kicker="الشفافية" title="سجل العمليات" sub="كل حركة في السيستم باسم مين وامتى. السجل ده مايتعدلش ولا يتمسح، حتى من الأدمن.">
        <form className="row"><select className="input" name="u" defaultValue={sp.u ?? ""}><option value="">كل المستخدمين</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select><button className="btn ghost">فلتر</button></form>
      </PageHead>
      <div className="list">
        {rows.length === 0 && <Empty>مفيش</Empty>}
        {rows.map((a) => (
          <div className="item" key={a.id} style={{ alignItems: "flex-start" }}>
            <div style={{ minWidth: 0 }}>
              <div className="t">{a.action}{a.entity ? <span className="muted small"> · {a.entity} #{a.entity_id}</span> : null}</div>
              <div className="s" style={{ wordBreak: "break-word" }}>{a.user_name ?? "النظام"} · {Object.entries(a.details ?? {}).filter(([, v]) => v !== null && v !== "" && typeof v !== "object").slice(0, 5).map(([k, v]) => `${k}: ${v}`).join(" · ")}</div>
            </div>
            <span className="small muted" style={{ flexShrink: 0 }}>{dt(a.created_at)}</span>
          </div>
        ))}
      </div>
      <div className="row section" style={{ justifyContent: "center" }}>
        {page > 0 && <a className="btn ghost sm" href={`?p=${page - 1}${sp.u ? `&u=${sp.u}` : ""}`}>الأحدث</a>}
        {rows.length === 50 && <a className="btn ghost sm" href={`?p=${page + 1}${sp.u ? `&u=${sp.u}` : ""}`}>الأقدم</a>}
      </div>
    </>
  );
}
