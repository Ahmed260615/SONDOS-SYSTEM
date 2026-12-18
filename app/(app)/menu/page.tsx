import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { NAV } from "@/lib/nav";
import { Icon } from "@/components/icons";
import { PageHead } from "@/components/ui";
import { logout } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AppOnly } from "@/components/NativePrint";

async function doLogout() {
  "use server";
  await logout();
  redirect("/login");
}

export default async function Menu() {
  const user = await requireUser();
  const items = NAV.filter((i) => i.roles.includes(user.role) && (!i.adminOnly || user.is_admin));
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <>
      <PageHead title="كل الصفحات" />
      {groups.map((g) => (
        <div key={g} className="section" style={{ marginTop: 18 }}>
          <div className="kicker" style={{ marginBottom: 8 }}>{g}</div>
          <div className="list">
            {items.filter((i) => i.group === g).map((i) => (
              <Link key={i.href} href={i.href} className="item"><span className="row"><Icon name={i.icon} style={{ width: 20, height: 20, color: "var(--muted)" }} />{i.label}</span><Icon name="arrow" style={{ width: 16, height: 16, color: "var(--muted)" }} /></Link>
            ))}
          </div>
        </div>
      ))}
      <AppOnly>
        <div className="section" style={{ marginTop: 18 }}>
          <div className="kicker" style={{ marginBottom: 8 }}>التطبيق</div>
          <div className="list">
            <Link href="/printers" className="item"><span className="row"><Icon name="print" style={{ width: 20, height: 20, color: "var(--muted)" }} />الطابعات (بلوتوث)</span><Icon name="arrow" style={{ width: 16, height: 16, color: "var(--muted)" }} /></Link>
          </div>
        </div>
      </AppOnly>
      <form action={doLogout} className="section"><button className="btn ghost block"><Icon name="logout" />خروج</button></form>
    </>
  );
}
