// Supabase access. Every read and write goes through two gated SQL functions (gl_read / gl_write)
// that check GL_SECRET, so the tables have no public policies at all. The secret lives only on the
// server (API routes); the browser never talks to Supabase directly.

const URL = () => process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const KEY = () => process.env.SUPABASE_KEY || process.env.NEXT_PUBLIC_SUPABASE_KEY || "";
const SECRET = () => {
  const s = process.env.GL_SECRET;
  if (!s) throw new Error("GL_SECRET missing: database access is server-only");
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
  return rpc("gl_read", { p_secret: SECRET(), p_table: table, p_match: match, p_order: order ?? null, p_limit: limit });
}

type Op = "insert" | "upsert" | "update" | "delete";
async function write(op: Op, table: string, rows?: any, match?: any, conflict?: string): Promise<any[]> {
  return rpc("gl_write", { p_secret: SECRET(), p_op: op, p_table: table, p_rows: rows ?? null, p_match: match ?? null, p_conflict: conflict ?? null });
}

export const insert = (table: string, rows: any) => write("insert", table, rows);
export const upsert = (table: string, rows: any, conflict?: string) => write("upsert", table, rows, undefined, conflict);
export const update = (table: string, set: any, match: any) => write("update", table, set, match);
export const remove = (table: string, match: any) => write("delete", table, undefined, match);

export async function logEvent(campaign_id: string | null, invitation_id: string | null, actor: string, type: string, detail: any = {}) {
  try {
    await insert("gl_events", { campaign_id, invitation_id, actor, type, detail });
  } catch (e) {
    console.error("event log failed", e);
  }
}
