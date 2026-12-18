"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";
import type { NavItem } from "@/lib/nav";

const active = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

export function SideNav({ items, brand }: { items: NavItem[]; brand: string }) {
  const path = usePathname();
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <nav className="side" aria-label="القائمة">
      <div className="brand">{brand}</div>
      {groups.map((g) => (
        <div key={g}>
          <div className="side-group">{g}</div>
          {items.filter((i) => i.group === g).map((i) => (
            <Link key={i.href} href={i.href} aria-current={active(path, i.href) ? "page" : undefined}>
              <Icon name={i.icon} />
              {i.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

export function TabBar({ items }: { items: { href: string; label: string; icon: string }[] }) {
  const path = usePathname();
  return (
    <nav className="tabbar" aria-label="التنقل">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className="tab" aria-current={active(path, i.href) ? "page" : undefined}>
          <Icon name={i.icon} />
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
