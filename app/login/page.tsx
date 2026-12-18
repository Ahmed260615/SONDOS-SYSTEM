import { redirect } from "next/navigation";
import { currentUser, login } from "@/lib/auth";
import { one } from "@/lib/db";
import { getSettings } from "@/lib/core";

async function doLogin(fd: FormData) {
  "use server";
  const ok = await login(String(fd.get("username") ?? ""), String(fd.get("password") ?? ""));
  redirect(ok ? "/" : "/login?err=1");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  if (await currentUser()) redirect("/");
  if (!(await one("select 1 from users limit 1"))) redirect("/setup");
  const { err } = await searchParams;
  const s = await getSettings();
  return (
    <main className="auth">
      <div className="box">
        <div className="mark">{s.brand.name}</div>
        <p className="sub" style={{ margin: "10px 0 28px" }}>نظام تتبع القطع من المصنع للعميل</p>
        {err && <div className="alert bad">اسم المستخدم أو كلمة السر غلط</div>}
        <form action={doLogin} className="form">
          <label className="f"><span>اسم المستخدم</span><input className="input" name="username" autoComplete="username" dir="ltr" required /></label>
          <label className="f"><span>كلمة السر</span><input className="input" name="password" type="password" autoComplete="current-password" dir="ltr" required /></label>
          <button className="btn block">دخول</button>
        </form>
      </div>
    </main>
  );
}
