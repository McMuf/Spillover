import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";

/**
 * A real Postgres in this process, set up the way Supabase sets one up: its sign-in table, its three
 * roles, and its habit of giving those roles access to everything new. For tests only.
 */
const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
  create function auth.uid() returns uuid language sql stable as
    $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

export type Role = "anon" | "authenticated" | "service_role";
export interface TestDb {
  db: PGlite;
  /** Run one statement the way the web address would: as this role, signed in as this person. */
  as: <T = Record<string, unknown>>(role: Role, user: string | null, sql: string, args?: unknown[]) => Promise<T[]>;
  person: (email: string) => Promise<string>;
}

export async function testDb(root = process.cwd()): Promise<TestDb> {
  const db = new PGlite();
  await db.exec(SUPABASE);
  const migrations = resolve(root, "../db/migrations");
  for (const file of (await readdir(migrations)).sort()) await db.exec(await readFile(resolve(migrations, file), "utf8"));
  return {
    db,
    as: <T,>(role: Role, user: string | null, sql: string, args: unknown[] = []) =>
      db.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [user ? JSON.stringify({ sub: user, role }) : ""]);
        await tx.exec(`set local role ${role}`);
        return (await tx.query<T>(sql, args)).rows;
      }),
    person: async (email) => (await db.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [email])).rows[0]!.id,
  };
}
