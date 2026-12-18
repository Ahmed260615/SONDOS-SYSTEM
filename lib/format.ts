export const egp = (n: number | null | undefined) =>
  (Math.round((n ?? 0) * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
export const dt = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—";
export const day = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long", year: "numeric" }) : "—";
export const monthName = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString("ar-EG", { month: "long", year: "numeric", timeZone: "UTC" });
};
