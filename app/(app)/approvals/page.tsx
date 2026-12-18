import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { APPROVAL_KINDS } from "@/lib/approvals";
import { dt } from "@/lib/format";
import { PageHead, Badge, Empty, Flash, STATUS_TONE } from "@/components/ui";
import { castVote } from "./actions";

const ST: Record<string, string> = { pending: "مستني", approved: "اتوافق", used: "اتنفذ", rejected: "اترفض" };

export default async function Approvals({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const user = await requireUser("partner");
  const rows = await q(`select a.*, u.name as by,
      coalesce((select json_agg(json_build_object('name', uu.name, 'decision', v.decision, 'uid', v.user_id)) from approval_votes v join users uu on uu.id=v.user_id where v.approval_id=a.id), '[]') as votes
    from approvals a left join users u on u.id=a.requested_by order by (a.status='pending') desc, a.id desc limit 80`);
  const pending = rows.filter((r) => r.status === "pending");
  const history = rows.filter((r) => r.status !== "pending");
  return (
    <>
      <PageHead kicker="الشركاء" title="الموافقات" sub={user.is_approver ? "إنت شريك الموافقات: الطلبات العادية بتستنى ردك، والكبيرة محتاجة التلاتة" : "الطلبات الكبيرة (أسعار المصنع، الجرد الافتتاحي، تقفيل الشهر) محتاجة صوتك"} />
      <Flash sp={await searchParams} />
      <h2>مستنية رد <Badge tone="warn">{pending.length}</Badge></h2>
      <div className="stack">
        {pending.length === 0 && <div className="card"><Empty>مفيش طلبات مستنية</Empty></div>}
        {pending.map((a) => {
          const mine = (a.votes as any[]).find((v) => v.uid === user.id);
          const canVote = a.required > 1 || user.is_approver;
          const yes = (a.votes as any[]).filter((v) => v.decision === "approve").length;
          return (
            <div className="card" key={a.id}>
              <div className="between wrap">
                <div className="kicker">{APPROVAL_KINDS[a.kind]?.name} · #{a.id} · {a.by} · {dt(a.created_at)}</div>
                {a.required > 1 && <Badge tone="warn">موافقة التلاتة · {yes}/{a.required}</Badge>}
              </div>
              <div style={{ fontWeight: 600, margin: "6px 0 10px" }}>{a.title}</div>
              {(a.votes as any[]).length > 0 && <div className="small muted" style={{ marginBottom: 10 }}>{(a.votes as any[]).map((v) => `${v.name}: ${v.decision === "approve" ? "موافق" : "رافض"}`).join(" · ")}</div>}
              {canVote && !mine ? (
                <form action={castVote} className="row wrap">
                  <input type="hidden" name="id" value={a.id} />
                  <input className="input" name="note" placeholder="ملاحظة (اختياري)" style={{ maxWidth: 260 }} />
                  <button className="btn" name="decision" value="approve">موافق</button>
                  <button className="btn danger" name="decision" value="reject">رفض</button>
                </form>
              ) : <div className="small muted">{mine ? "صوتك اتسجل" : "الطلب ده لشريك الموافقات"}</div>}
            </div>
          );
        })}
      </div>
      <div className="section">
        <h2>اللي اتقفل</h2>
        <div className="list">
          {history.length === 0 && <Empty>مفيش</Empty>}
          {history.map((a) => (
            <div className="item" key={a.id}>
              <div><div className="t">{a.title}</div><div className="s">{APPROVAL_KINDS[a.kind]?.name} · {a.by} · {dt(a.decided_at)} · {(a.votes as any[]).map((v) => v.name).join("، ")}</div></div>
              <Badge tone={STATUS_TONE[a.status]}>{ST[a.status]}</Badge>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
