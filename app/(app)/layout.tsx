import { requireUser, ROLE_NAMES } from "@/lib/auth";
import { getSettings } from "@/lib/core";
import { NAV, TABS } from "@/lib/nav";
import { SideNav, TabBar } from "@/components/Nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const s = await getSettings();
  const items = NAV.filter((i) => i.roles.includes(user.role) && (!i.adminOnly || user.is_admin));
  const tabs = TABS[user.role].map(({ href, label }) => {
    if (href === "/menu") return { href, label: "المزيد", icon: "menu" };
    const n = NAV.find((x) => x.href === href)!;
    return { href, label: label ?? n.label, icon: n.icon };
  });
  return (
    <div className="shell">
      <SideNav items={items} brand={s.brand.name} />
      <div className="main">
        <header className="topbar">
          <div className="brand">{s.brand.name}</div>
          <div className="who">
            <b>{user.name}</b>
            {ROLE_NAMES[user.role]}
            {user.is_approver ? " · الموافقات" : ""}
          </div>
        </header>
        <div className="content">{children}</div>
      </div>
      <TabBar items={tabs} />
    </div>
  );
}
