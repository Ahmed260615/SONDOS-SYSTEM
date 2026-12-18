import { requireUser, ROLE_NAMES } from "@/lib/auth";
import { q } from "@/lib/db";
import { getSettings } from "@/lib/core";
import { PageHead, Flash, Badge } from "@/components/ui";
import { addUser, proposePolicy, saveGeneral, updateUser } from "./actions";

export default async function Settings({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const me = await requireUser("partner");
  const s = await getSettings();
  const users = await q("select * from users order by role, id");
  const pendingPolicy = (await q("select id from approvals where kind='discount_policy' and status='pending'")).length;
  return (
    <>
      <PageHead kicker="الشركاء" title="الإعدادات" />
      <Flash sp={await searchParams} />
      <div className="grid g2" style={{ alignItems: "start" }}>
        <form action={saveGeneral} className="card form">
          <h2>عام</h2>
          <div className="grid g2">
            <label className="f"><span>اسم البراند</span><input className="input" name="brand_name" defaultValue={s.brand.name} /></label>
            <label className="f"><span>جملة تحت الاسم</span><input className="input" name="tagline" defaultValue={s.brand.tagline} /></label>
          </div>
          <div className="kicker">نسبة الزيادة الافتراضية على سعر المصنع (%)</div>
          <div className="grid g3">
            <label className="f"><span>ستور</span><input className="input" name="m_store" type="number" defaultValue={s.markup.store} /></label>
            <label className="f"><span>أونلاين</span><input className="input" name="m_online" type="number" defaultValue={s.markup.online} /></label>
            <label className="f"><span>جملة</span><input className="input" name="m_wholesale" type="number" defaultValue={s.markup.wholesale} /></label>
          </div>
          <div className="grid g3">
            <label className="f"><span>مدة الاستبدال (ساعة)</span><input className="input" name="exchange_hours" type="number" defaultValue={s.exchange_hours} /></label>
            <label className="f"><span>شركة الشحن</span><input className="input" name="courier_name" defaultValue={s.courier.name} /></label>
            <label className="f"><span>تكلفة الشحن الافتراضية</span><input className="input" name="courier_cost" type="number" defaultValue={s.courier.default_cost} /></label>
          </div>
          <div><button className="btn">حفظ</button></div>
        </form>

        <form action={proposePolicy} className="card form">
          <h2>سياسة الخصومات</h2>
          <p className="sub small">الأكواد اللي الكاشير والموديريتور يقدروا يستخدموها من غير موافقة. أي تغيير هنا محتاج موافقة التلاتة. كل سطر: الكود النسبة من لـ</p>
          <textarea className="input mono" name="codes" style={{ minHeight: 120 }} defaultValue={s.discount_policy.codes.map((c) => `${c.code} ${c.percent} ${c.from} ${c.to}`.trim()).join("\n")} placeholder="EID20 20 2027-03-25 2027-04-05" />
          {pendingPolicy ? <Badge tone="warn">في تعديل مستني الموافقة</Badge> : <div><button className="btn ghost">ابعت التعديل للموافقة</button></div>}
        </form>
      </div>

      <div className="section">
        <h2>المستخدمين</h2>
        <div className="list">
          {users.map((u) => (
            <form action={updateUser} className="item wrap" key={u.id}>
              <input type="hidden" name="id" value={u.id} />
              <div>
                <div className="t">{u.name} {!u.active && <Badge tone="bad">موقوف</Badge>} {u.is_admin && <Badge>أدمن</Badge>}</div>
                <div className="s"><span className="mono">{u.username}</span> · {ROLE_NAMES[u.role as keyof typeof ROLE_NAMES]}{u.role === "partner" && me.is_admin ? ` · ${u.partner_share}%` : ""}</div>
              </div>
              {me.is_admin && (
                <div className="row wrap small">
                  <label className="row"><input type="checkbox" name="active" defaultChecked={u.active} /> شغال</label>
                  {u.role === "partner" && <label className="row"><input type="checkbox" name="is_approver" defaultChecked={u.is_approver} /> شريك الموافقات</label>}
                  <input className="input" name="password" type="password" placeholder="كلمة سر جديدة" style={{ width: 150 }} />
                  <button className="btn ghost sm">حفظ</button>
                </div>
              )}
            </form>
          ))}
        </div>
        {me.is_admin && (
          <details className="card" style={{ marginTop: 12 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>مستخدم جديد</summary>
            <form action={addUser} className="form" style={{ marginTop: 12 }}>
              <div className="grid g3">
                <label className="f"><span>الاسم</span><input className="input" name="name" required /></label>
                <label className="f"><span>اسم الدخول (إنجليزي)</span><input className="input" name="username" dir="ltr" required /></label>
                <label className="f"><span>كلمة السر</span><input className="input" name="password" type="password" dir="ltr" required /></label>
                <label className="f"><span>الدور</span><select className="input" name="role"><option value="cashier">كاشير</option><option value="factory">مسؤول المصنع</option><option value="moderator">موديريتور</option><option value="partner">شريك</option></select></label>
                <label className="f"><span>نسبة الربح (للشركاء)</span><input className="input" name="share" type="number" /></label>
                <label className="row small" style={{ alignSelf: "end" }}><input type="checkbox" name="is_approver" /> شريك الموافقات</label>
              </div>
              <div><button className="btn">إضافة</button></div>
            </form>
          </details>
        )}
      </div>
    </>
  );
}
