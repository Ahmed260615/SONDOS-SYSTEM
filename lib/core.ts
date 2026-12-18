import "server-only";
import { type Db, money, one, q } from "./db";
import type { User } from "./auth";

/* ---------- settings ---------- */
export interface Settings {
  brand: { name: string; tagline: string };
  markup: { store: number; online: number; wholesale: number };
  discount_policy: { codes: { code: string; percent: number; from: string; to: string }[] };
  exchange_hours: number;
  courier: { name: string; default_cost: number };
}
export const DEFAULT_SETTINGS: Settings = {
  brand: { name: "سندس", tagline: "ملابس من المصنع للستور" },
  markup: { store: 25, online: 25, wholesale: 10 },
  discount_policy: { codes: [] },
  exchange_hours: 48,
  courier: { name: "شركة الشحن", default_cost: 60 },
};
export async function getSettings(d?: Db): Promise<Settings> {
  const rows = await (d ?? { q }).q<{ key: string; value: any }>("select key, value from settings");
  const s: any = structuredClone(DEFAULT_SETTINGS);
  for (const r of rows) s[r.key] = r.value;
  return s;
}
export async function setSetting(d: Db, key: keyof Settings, value: unknown) {
  await d.q(
    "insert into settings (key, value) values ($1, $2::jsonb) on conflict (key) do update set value = excluded.value",
    [key, JSON.stringify(value)],
  );
}

/* ---------- audit ---------- */
export async function audit(d: Db, user: User | null, action: string, entity?: string, entityId?: number, details: object = {}) {
  await d.q("insert into audit_log (user_id, action, entity, entity_id, details) values ($1,$2,$3,$4,$5::jsonb)", [
    user?.id ?? null,
    action,
    entity ?? null,
    entityId ?? null,
    JSON.stringify(details),
  ]);
}

/* ---------- helpers ---------- */
export const pad = (n: number, w = 6) => String(n).padStart(w, "0");
export const monthOf = (d = new Date()) => {
  // Cairo time
  const s = d.toLocaleString("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit" });
  return s.slice(0, 7);
};
export async function locationId(d: Db, code: "factory" | "store") {
  return (await d.one<{ id: number }>("select id from locations where code=$1", [code]))!.id;
}

/** Extract a piece code from a scan: accepts "SND-000123" or a full verify URL ".../p/SND-000123". */
export function parseCode(raw: string) {
  const s = raw.trim().toUpperCase();
  const m = s.match(/SND-\d{4,}/);
  return m ? m[0] : s;
}

export interface PieceInfo {
  id: number;
  code: string;
  status: string;
  grade: string;
  second_price: number | null;
  factory_price: number;
  location_id: number | null;
  location_code: string | null;
  location_name: string | null;
  variant_id: number;
  sku: string;
  color: string;
  size: string;
  model_id: number;
  model_name: string;
  model_code: string;
  store_price: number | null;
  online_price: number | null;
  wholesale_price: number | null;
}
export const PIECE_SELECT = `
  select p.id, p.code, p.status, p.grade, p.second_price, p.factory_price, p.location_id,
         l.code as location_code, l.name as location_name,
         v.id as variant_id, v.sku, v.color, v.size,
         m.id as model_id, m.name as model_name, m.code as model_code,
         (select price from prices where model_id=m.id and channel='store') as store_price,
         (select price from prices where model_id=m.id and channel='online') as online_price,
         (select price from prices where model_id=m.id and channel='wholesale') as wholesale_price
    from pieces p join variants v on v.id=p.variant_id join models m on m.id=v.model_id
    left join locations l on l.id=p.location_id`;

export async function getPiece(d: Db, raw: string) {
  return d.one<PieceInfo>(`${PIECE_SELECT} where p.code=$1`, [parseCode(raw)]);
}

/** Selling price of a piece for a channel (seconds use their own price). */
export function priceFor(p: PieceInfo, channel: "store" | "online" | "wholesale") {
  if (p.grade === "second" && p.second_price != null) return p.second_price;
  return (p as any)[`${channel}_price`] ?? 0;
}

export async function move(
  d: Db,
  pieceId: number,
  kind: string,
  opts: { from?: number | null; to?: number | null; status: string; location?: number | null; ref_type?: string; ref_id?: number; note?: string; user?: User | null },
) {
  await d.q("update pieces set status=$2, location_id=$3, updated_at=now() where id=$1", [
    pieceId,
    opts.status,
    opts.location === undefined ? opts.to ?? null : opts.location,
  ]);
  await d.q(
    "insert into movements (piece_id, kind, from_location, to_location, ref_type, ref_id, note, user_id) values ($1,$2,$3,$4,$5,$6,$7,$8)",
    [pieceId, kind, opts.from ?? null, opts.to ?? null, opts.ref_type ?? null, opts.ref_id ?? null, opts.note ?? null, opts.user?.id ?? null],
  );
}

/* ---------- profit ---------- */
export async function addProfit(
  d: Db,
  e: { source: string; ref_type?: string; ref_id?: number; revenue: number; cost: number; note?: string; profit?: number },
) {
  let month = monthOf();
  // never post into a closed month
  while (await d.one("select 1 from month_closes where month=$1 and status='closed'", [month])) {
    const [y, m] = month.split("-").map(Number);
    month = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  }
  const profit = money(e.profit ?? e.revenue - e.cost);
  await d.q(
    "insert into profit_entries (month, source, ref_type, ref_id, revenue, cost, profit, note) values ($1,$2,$3,$4,$5,$6,$7,$8)",
    [month, e.source, e.ref_type ?? null, e.ref_id ?? null, money(e.revenue), money(e.cost), profit, e.note ?? null],
  );
}

/* ---------- labels ---------- */
export const STATUS_NAMES: Record<string, string> = {
  labelled: "ليبل اتطبع، لسه ما اتعملهوش سكان",
  in_stock: "متاحة",
  in_transit: "في الطريق",
  reserved: "محجوزة لأوردر",
  with_courier: "مع شركة الشحن",
  sold: "اتباعت",
  lost: "مفقودة",
};
export const PAYMENT_NAMES: Record<string, string> = {
  cash: "كاش",
  card: "فيزا",
  instapay: "إنستاباي",
  vodafone: "فودافون كاش",
  credit: "رصيد عميل",
  cod: "كاش عند الاستلام",
  prepaid: "مدفوع مقدماً",
};
export const ORDER_STATUS: Record<string, string> = {
  new: "جديد",
  ready: "جاهز للشحن",
  with_courier: "مع المندوب",
  delivered: "اتسلّم",
  refused: "مرفوض",
  returned: "رجع المخزن",
  cancelled: "ملغي",
};

export async function nextPieceCodes(d: Db, n: number) {
  const rows = await d.q<{ v: string }>("select nextval('piece_seq')::text as v from generate_series(1,$1)", [n]);
  return rows.map((r) => `SND-${pad(Number(r.v))}`);
}
