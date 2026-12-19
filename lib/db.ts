import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Tiny database layer. Uses Supabase / any Postgres when DATABASE_URL is set,
 * otherwise an embedded Postgres (PGlite) stored in ./.data/pg so the system
 * runs anywhere with zero setup.
 */
export type Row = Record<string, any>;
export interface Db {
  q<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
  one<T = Row>(text: string, params?: unknown[]): Promise<T | null>;
}
interface Driver extends Db {
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  exec(text: string): Promise<void>;
}

const g = globalThis as unknown as { __sondosDb?: Promise<Driver> };

async function makePglite(): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = path.join(process.cwd(), ".data", "pg");
  fs.mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir);
  await pg.waitReady;
  const wrap = (c: { query: (t: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }): Db => ({
    async q(text, params = []) {
      return (await c.query(text, params)).rows as any[];
    },
    async one(text, params = []) {
      return ((await c.query(text, params)).rows[0] as any) ?? null;
    },
  });
  // PGlite is single-connection: serialise transactions.
  let chain: Promise<unknown> = Promise.resolve();
  return {
    ...wrap(pg),
    tx(fn) {
      const run = chain.then(() => pg.transaction((t) => fn(wrap(t as any))));
      chain = run.catch(() => undefined);
      return run;
    },
    async exec(text) {
      await pg.exec(text);
    },
  };
}

async function makePostgres(url: string): Promise<Driver> {
  const postgres = (await import("postgres")).default;
  const sql = postgres(url, {
    max: 5,
    prepare: false,
    types: {
      bigint: postgres.BigInt,
      // the app passes JSON already stringified (`$1::jsonb` with JSON.stringify): send it as is,
      // otherwise postgres-js encodes it a second time and jsonb ends up holding a string.
      json: { to: 3802, from: [114, 3802], serialize: (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x)), parse: (x: string) => JSON.parse(x) },
    } as any,
  });
  // postgres-js refuses undefined parameters; PGlite (used in dev) sends them as NULL. Match it.
  const p = (params: unknown[]) => params.map((v) => (v === undefined ? null : v)) as any[];
  const wrap = (s: any): Db => ({
    async q(text, params = []) {
      return [...(await s.unsafe(text, p(params)))] as any[];
    },
    async one(text, params = []) {
      return ((await s.unsafe(text, p(params)))[0] as any) ?? null;
    },
  });
  return {
    ...wrap(sql),
    tx(fn) {
      return sql.begin((t: any) => fn(wrap(t))) as any;
    },
    async exec(text) {
      await sql.unsafe(text);
    },
  };
}

async function init(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  const d = url ? await makePostgres(url) : await makePglite();
  const schema = fs.readFileSync(path.join(process.cwd(), "db", "schema.sql"), "utf8");
  // On a shared Postgres several server instances can start at once (Vercel): the lock makes
  // them apply the schema one after another. A multi-statement query runs as one transaction.
  await d.exec(url ? "select pg_advisory_xact_lock(724001);\n" + schema : schema);
  await d.exec(`
    insert into locations (code, name) values ('factory','المصنع'), ('store','الستور') on conflict do nothing;
  `);
  return d;
}

export function db(): Promise<Driver> {
  if (!g.__sondosDb) g.__sondosDb = init();
  return g.__sondosDb;
}

export async function q<T = Row>(text: string, params: unknown[] = []) {
  return (await db()).q<T>(text, params);
}
export async function one<T = Row>(text: string, params: unknown[] = []) {
  return (await db()).one<T>(text, params);
}
export async function tx<T>(fn: (db: Db) => Promise<T>) {
  return (await db()).tx(fn);
}

export const money = (n: number) => Math.round(n * 100) / 100;
