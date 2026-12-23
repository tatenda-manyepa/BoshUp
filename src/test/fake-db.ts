/**
 * A tiny in-memory stand-in for the Supabase query builder, covering only the
 * calls BoshUp!'s server code makes. Used to test the agent and webhook flow
 * without a database. Real constraints (RLS, overlap) are tested in SQL.
 */
import { randomUUID } from "node:crypto";

type Row = Record<string, unknown>;
type Filter = (r: Row) => boolean;

const DEFAULTS: Record<string, () => Row> = {
  businesses: () => ({ timezone: "Europe/London", plan: "trial", agent_enabled: true, agent_name: "Jo", first_booking_at: null, created_at: new Date().toISOString() }),
  conversations: () => ({ agent_paused: false, status: "open", last_message_at: new Date().toISOString(), created_at: new Date().toISOString() }),
  messages: () => ({ meta: {}, wa_message_id: null }),
  customers: () => ({ name: null, phone: null, postcode: null, address: null, lat: null, lng: null, notes: null, created_at: new Date().toISOString() }),
  bookings: () => ({ status: "pending", deposit_status: "none", created_at: new Date().toISOString() }),
  handovers: () => ({ resolved_at: null, urgent: false, created_at: new Date().toISOString() }),
  voice_calls: () => ({ status: "live", is_test: false, seconds: 0, actions: [], summary: null, followup: null, check_note: null, ended_at: null }),
};

const UNIQUE: Record<string, string[][]> = {
  messages: [["wa_message_id"]],
  conversations: [["business_id", "channel", "external_id"]],
  customers: [["business_id", "phone"]],
  jo_messages: [["wa_message_id"]],
  job_feedback: [["booking_id"]],
};

let clock = 0;
function stamp(): string {
  // Strictly increasing timestamps so ordering by created_at is stable.
  clock += 1;
  return new Date(Date.UTC(2027, 0, 1) + clock).toISOString();
}

export class FakeDb {
  tables: Record<string, Row[]> = {};
  table(name: string) {
    return (this.tables[name] ??= []);
  }
  from(name: string) {
    return new Query(this, name);
  }
}

class Query implements PromiseLike<{ data: unknown; error: unknown; count?: number }> {
  private filters: Filter[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private max?: number;
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: Row[] = [];
  private patch: Row = {};
  private onConflict?: string;
  private mode: "many" | "single" | "maybe" = "many";
  private returning = false;

  constructor(
    private db: FakeDb,
    private name: string,
  ) {}

  select() {
    if (this.op !== "select") this.returning = true;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.op = "insert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  upsert(rows: Row | Row[], opts?: { onConflict?: string }) {
    this.op = "upsert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.onConflict = opts?.onConflict;
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.patch = patch;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(col: string, v: unknown) {
    this.filters.push((r) => r[col] === v);
    return this;
  }
  neq(col: string, v: unknown) {
    this.filters.push((r) => r[col] !== v);
    return this;
  }
  is(col: string, v: unknown) {
    this.filters.push((r) => (r[col] ?? null) === v);
    return this;
  }
  in(col: string, vs: unknown[]) {
    this.filters.push((r) => vs.includes(r[col]));
    return this;
  }
  lt(col: string, v: string) {
    this.filters.push((r) => String(r[col]) < v);
    return this;
  }
  gt(col: string, v: string) {
    this.filters.push((r) => String(r[col]) > v);
    return this;
  }
  gte(col: string, v: string) {
    this.filters.push((r) => String(r[col]) >= v);
    return this;
  }
  lte(col: string, v: string) {
    this.filters.push((r) => String(r[col]) <= v);
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending ?? true });
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  returns<T>() {
    return this as unknown as PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>;
  }
  single<T>() {
    this.mode = "single";
    return this as unknown as PromiseLike<{ data: T; error: { message: string; code?: string } | null }>;
  }
  maybeSingle<T>() {
    this.mode = "maybe";
    return this as unknown as PromiseLike<{ data: T | null; error: null }>;
  }

  private conflict(row: Row): Row | undefined {
    const keys = this.onConflict ? [this.onConflict.split(",")] : (UNIQUE[this.name] ?? []);
    const t = this.db.table(this.name);
    for (const k of keys) {
      if (k.some((c) => row[c] == null)) continue;
      const hit = t.find((r) => k.every((c) => r[c] === row[c]));
      if (hit) return hit;
    }
    if (row.id) return t.find((r) => r.id === row.id);
    return undefined;
  }

  private run(): { data: unknown; error: { message: string; code?: string } | null } {
    const t = this.db.table(this.name);
    let rows: Row[] = [];
    if (this.op === "insert") {
      for (const p of this.payload) {
        if ((UNIQUE[this.name] ?? []).length && this.conflict(p)) return { data: null, error: { message: "duplicate", code: "23505" } };
        const row = { id: randomUUID(), ...(DEFAULTS[this.name]?.() ?? {}), created_at: stamp(), ...p };
        t.push(row);
        rows.push(row);
      }
    } else if (this.op === "upsert") {
      for (const p of this.payload) {
        const existing = this.conflict(p);
        if (existing) {
          Object.assign(existing, p);
          rows.push(existing);
        } else {
          const row = { id: randomUUID(), ...(DEFAULTS[this.name]?.() ?? {}), created_at: stamp(), ...p };
          t.push(row);
          rows.push(row);
        }
      }
    } else {
      rows = t.filter((r) => this.filters.every((f) => f(r)));
      if (this.op === "update") rows.forEach((r) => Object.assign(r, this.patch));
      if (this.op === "delete") this.db.tables[this.name] = t.filter((r) => !rows.includes(r));
    }
    for (const o of [...this.orders].reverse()) {
      rows = [...rows].sort((a, b) => (String(a[o.col]) < String(b[o.col]) ? -1 : String(a[o.col]) > String(b[o.col]) ? 1 : 0) * (o.asc ? 1 : -1));
    }
    if (this.max != null) rows = rows.slice(0, this.max);
    // Copies, like the real thing: a row read earlier doesn't change under the caller.
    rows = rows.map((r) => ({ ...r }));
    if (this.mode === "single") return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: `expected 1 row, got ${rows.length}` } };
    if (this.mode === "maybe") return { data: rows[0] ?? null, error: null };
    return { data: this.op === "select" || this.returning ? rows : null, error: null };
  }

  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null) {
    try {
      return Promise.resolve(this.run()).then(ok, fail);
    } catch (e) {
      return Promise.reject(e).then(ok, fail);
    }
  }
}
