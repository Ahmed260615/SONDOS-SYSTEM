import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { one, q } from "./db";

export type Role = "partner" | "factory" | "cashier" | "moderator";
export interface User {
  id: number;
  name: string;
  username: string;
  role: Role;
  is_admin: boolean;
  is_approver: boolean;
  partner_share: number;
  location_id: number | null;
}

const COOKIE = "sondos_session";

export function hashPassword(pw: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}
export function checkPassword(pw: string, stored: string) {
  const [salt, hash] = stored.split(":");
  const test = crypto.scryptSync(pw, salt, 32);
  return crypto.timingSafeEqual(test, Buffer.from(hash, "hex"));
}

export async function login(username: string, password: string) {
  const u = await one<{ id: number; pass_hash: string; active: boolean }>(
    "select id, pass_hash, active from users where username = $1",
    [username.trim().toLowerCase()],
  );
  if (!u || !u.active || !checkPassword(password, u.pass_hash)) return false;
  const token = crypto.randomBytes(32).toString("hex");
  await q("insert into sessions (token, user_id, expires_at) values ($1, $2, now() + interval '30 days')", [token, u.id]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return true;
}

export async function logout() {
  const c = await cookies();
  const t = c.get(COOKIE)?.value;
  if (t) await q("delete from sessions where token = $1", [t]);
  c.delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  return one<User>(
    `select u.id, u.name, u.username, u.role, u.is_admin, u.is_approver, u.partner_share, u.location_id
       from sessions s join users u on u.id = s.user_id
      where s.token = $1 and s.expires_at > now() and u.active`,
    [t],
  );
}

/** Use at the top of every page/action. Redirects to login, or home when the role is not allowed. */
export async function requireUser(...roles: Role[]): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (roles.length && !roles.includes(u.role)) redirect("/?err=" + encodeURIComponent("الصفحة دي مش ضمن صلاحياتك"));
  return u;
}

export const ROLE_NAMES: Record<Role, string> = {
  partner: "المسؤول",
  factory: "مسؤول المصنع",
  cashier: "كاشير",
  moderator: "موديريتور",
};
