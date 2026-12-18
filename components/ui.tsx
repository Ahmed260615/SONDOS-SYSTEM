import Link from "next/link";
import { Icon } from "./icons";
import { egp } from "@/lib/format";

export function PageHead({ kicker, title, sub, children }: { kicker?: string; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {kicker && <div className="kicker">{kicker}</div>}
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children && <div className="row wrap">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, unit, hint }: { label: string; value: React.ReactNode; unit?: string; hint?: string }) {
  return (
    <div className="card stat">
      <div className="label">{label}</div>
      <div className="value">{value}{unit && <small>{unit}</small>}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export const Money = ({ v }: { v: number | null | undefined }) => <span className="num">{egp(v)}</span>;

export function Badge({ tone, children }: { tone?: "ok" | "warn" | "bad"; children: React.ReactNode }) {
  return <span className={"badge " + (tone ?? "")}>{children}</span>;
}

export function Flash({ sp }: { sp: { err?: string; ok?: string } }) {
  return (
    <>
      {sp.err && <div className="alert bad">{sp.err}</div>}
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
    </>
  );
}

export function LinkBtn({ href, children, ghost, icon }: { href: string; children: React.ReactNode; ghost?: boolean; icon?: string }) {
  return (
    <Link href={href} className={"btn" + (ghost ? " ghost" : "")}>
      {icon && <Icon name={icon} />}
      {children}
    </Link>
  );
}

export const Empty = ({ children }: { children: React.ReactNode }) => <div className="empty">{children}</div>;

export const STATUS_TONE: Record<string, "ok" | "warn" | "bad" | undefined> = {
  in_stock: "ok", in_transit: "warn", reserved: "warn", with_courier: "warn", labelled: "warn", lost: "bad", sold: undefined,
  new: "warn", ready: "warn", delivered: "ok", refused: "bad", returned: undefined, cancelled: "bad",
  pending: "warn", approved: "ok", rejected: "bad", used: "ok", pending_approval: "warn",
};
