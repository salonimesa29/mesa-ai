// Supabase access. Every read and write goes through two gated SQL functions (al_read / al_write)
// that check AL_SECRET, so the al_ tables have no public policies at all. The secret lives only on
// the server; the browser never talks to Supabase directly.

const URL = () => process.env.SUPABASE_URL || "";
const KEY = () => process.env.SUPABASE_KEY || "";
const SECRET = () => {
  const s = process.env.AL_SECRET;
  if (!s) throw new Error("AL_SECRET missing: database access is server-only");
  return s;
};

async function rpc(fn: string, body: any) {
  const r = await fetch(`${URL()}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: KEY(), Authorization: `Bearer ${KEY()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`${fn} failed: ${r.status} ${await r.text()}`);
  return r.json();
}

export async function read<T = any>(table: string, match: Record<string, any> = {}, order?: string, limit = 1000): Promise<T[]> {
  return rpc("al_read", { p_secret: SECRET(), p_table: table, p_match: match, p_order: order ?? null, p_limit: limit });
}

type Op = "insert" | "upsert" | "update" | "delete";
async function write(op: Op, table: string, rows?: any, match?: any, conflict?: string): Promise<any[]> {
  return rpc("al_write", { p_secret: SECRET(), p_op: op, p_table: table, p_rows: rows ?? null, p_match: match ?? null, p_conflict: conflict ?? null });
}

export const insert = (table: string, rows: any) => write("insert", table, rows);
export const upsert = (table: string, rows: any, conflict?: string) => write("upsert", table, rows, undefined, conflict);
export const update = (table: string, set: any, match: any) => write("update", table, set, match);
export const remove = (table: string, match: any) => write("delete", table, undefined, match);

export async function logEvent(type: string, detail: any = {}) {
  try {
    await insert("al_events", { type, detail });
  } catch (e) {
    console.error("event log failed", e);
  }
}

export async function getState<T = any>(k: string): Promise<T | null> {
  const rows = await read("al_state", { k }, undefined, 1);
  return rows[0]?.v ?? null;
}
export async function setState(k: string, v: any) {
  await upsert("al_state", { k, v, updated_at: new Date().toISOString() });
}
