import { redirect } from "next/navigation";
import { one, tx } from "@/lib/db";
import { hashPassword, login } from "@/lib/auth";
import { audit } from "@/lib/core";

/** First run only: creates the three partner accounts. Disappears once any user exists. */
async function setup(fd: FormData) {
  "use server";
  if (await one("select 1 from users limit 1")) redirect("/login");
  const rows = [0, 1, 2].map((i) => ({
    name: String(fd.get(`name${i}`) ?? "").trim(),
    username: String(fd.get(`user${i}`) ?? "").trim().toLowerCase(),
    pw: String(fd.get(`pw${i}`) ?? ""),
    share: Number(fd.get(`share${i}`)),
  }));
  if (rows.some((r) => !r.name || !r.username || r.pw.length < 6) || rows.reduce((s, r) => s + r.share, 0) !== 100) redirect("/setup?err=1");
  const approver = Number(fd.get("approver"));
  await tx(async (d) => {
    for (const [i, r] of rows.entries())
      await d.q("insert into users (name, username, pass_hash, role, is_admin, is_approver, partner_share) values ($1,$2,$3,'partner',$4,$5,$6)",
        [r.name, r.username, hashPassword(r.pw), i > 0, i === approver, r.share]);
    await audit(d, null, "تشغيل السيستم لأول مرة", "system", undefined, { partners: rows.map((r) => `${r.name} ${r.share}%`) });
  });
  await login(rows[1].username, rows[1].pw);
  redirect("/");
}

export default async function Setup({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  if (await one("select 1 from users limit 1")) redirect("/login");
  const { err } = await searchParams;
  const defaults = [["صاحب المصنع", 50], ["الشريك الممول ١", 25], ["الشريك الممول ٢", 25]] as const;
  return (
    <main className="auth">
      <div className="box" style={{ maxWidth: 640 }}>
        <div className="mark">سندس</div>
        <h1 style={{ marginTop: 18 }}>تشغيل السيستم</h1>
        <p className="sub">حسابات التلاتة شركاء ونسبة كل واحد من الربح. الممولين (التاني والتالت) بيبقوا أدمن تقني.</p>
        {err && <div className="alert bad" style={{ marginTop: 14 }}>كمّل البيانات، وكلمة السر 6 حروف على الأقل، والنسب مجموعها 100</div>}
        <form action={setup} className="form" style={{ marginTop: 20 }}>
          {defaults.map(([label, share], i) => (
            <div className="card grid g4" key={i}>
              <label className="f"><span>{label}</span><input className="input" name={`name${i}`} placeholder="الاسم" required /></label>
              <label className="f"><span>اسم الدخول</span><input className="input" name={`user${i}`} dir="ltr" required /></label>
              <label className="f"><span>كلمة السر</span><input className="input" name={`pw${i}`} type="password" dir="ltr" required /></label>
              <label className="f"><span>النسبة %</span><input className="input" name={`share${i}`} type="number" defaultValue={share} required /></label>
            </div>
          ))}
          <label className="f"><span>شريك الموافقات (خصومات، إلغاء، جملة…)</span>
            <select className="input" name="approver" defaultValue="0">{defaults.map(([l], i) => <option key={i} value={i}>{l}</option>)}</select>
          </label>
          <button className="btn">ابدأ</button>
        </form>
      </div>
    </main>
  );
}
