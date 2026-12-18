import type { Role } from "./auth";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  roles: Role[];
  group: string;
  adminOnly?: boolean;
}

const ALL: Role[] = ["partner", "factory", "cashier", "moderator"];

export const NAV: NavItem[] = [
  { href: "/", label: "الرئيسية", icon: "home", roles: ["partner", "factory", "moderator"], group: "عام" },
  { href: "/scan", label: "سكان قطعة", icon: "scan", roles: ALL, group: "عام" },
  { href: "/inventory", label: "المخزون", icon: "box", roles: ALL, group: "عام" },
  { href: "/approvals", label: "الموافقات", icon: "approve", roles: ["partner"], group: "عام" },

  { href: "/models", label: "الموديلات والأسعار", icon: "tag", roles: ["partner", "factory"], group: "المصنع" },
  { href: "/production", label: "الإنتاج والليبلز", icon: "layers", roles: ["partner", "factory"], group: "المصنع" },
  { href: "/transfers", label: "التحويلات", icon: "transfer", roles: ["partner", "factory", "cashier"], group: "المصنع" },
  { href: "/stocktake", label: "الجرد", icon: "count", roles: ["partner", "factory", "cashier"], group: "المصنع" },

  { href: "/pos", label: "الكاشير", icon: "pos", roles: ["partner", "cashier"], group: "الستور" },
  { href: "/sales", label: "الفواتير", icon: "receipt", roles: ["partner", "cashier"], group: "الستور" },
  { href: "/exchange", label: "استبدال", icon: "exchange", roles: ["partner", "cashier"], group: "الستور" },

  { href: "/orders", label: "أوردرات الأونلاين", icon: "orders", roles: ["partner", "factory", "moderator"], group: "الأونلاين والجملة" },
  { href: "/shipping", label: "الشحن والتحصيل", icon: "truck", roles: ["partner", "factory"], group: "الأونلاين والجملة" },
  { href: "/wholesale", label: "الجملة", icon: "store", roles: ["partner", "factory"], group: "الأونلاين والجملة" },

  { href: "/profits", label: "الأرباح", icon: "coins", roles: ["partner"], group: "الإدارة" },
  { href: "/shares", label: "تقسيم الأرباح", icon: "users", roles: ["partner"], group: "الإدارة", adminOnly: true },
  { href: "/reports", label: "التقارير", icon: "chart", roles: ["partner"], group: "الإدارة" },
  { href: "/audit", label: "سجل العمليات", icon: "log", roles: ["partner"], group: "الإدارة" },
  { href: "/settings", label: "الإعدادات", icon: "settings", roles: ["partner"], group: "الإدارة" },
];

/** Bottom tabs per role: only what that job uses every day. The label overrides the menu label. */
export const TABS: Record<Role, { href: string; label?: string }[]> = {
  partner: [{ href: "/" }, { href: "/approvals" }, { href: "/scan", label: "سكان" }, { href: "/profits" }, { href: "/menu" }],
  factory: [{ href: "/" }, { href: "/production", label: "الإنتاج" }, { href: "/transfers" }, { href: "/orders", label: "الأوردرات" }, { href: "/menu" }],
  cashier: [{ href: "/pos", label: "بيع" }, { href: "/sales" }, { href: "/exchange" }, { href: "/transfers", label: "البضاعة" }, { href: "/menu" }],
  moderator: [{ href: "/" }, { href: "/orders", label: "الأوردرات" }, { href: "/inventory" }, { href: "/menu" }],
};
