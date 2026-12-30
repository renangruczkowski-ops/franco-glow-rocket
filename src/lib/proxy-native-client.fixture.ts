// Test-only adapter. Always Unix socket, never reads managed PG* configuration.
import postgres from "postgres";
export const nativeSql = () =>
  postgres({
    host: "/tmp/proxy-native/socket",
    port: 55439,
    database: "postgres",
    username: "lovable",
    password: "",
    ssl: false,
    max: 1,
    connection: {
      application_name: "proxy-isolated-native",
      statement_timeout: 10000,
      lock_timeout: 5000,
    },
  });
type Row = Record<string, unknown>;
export function nativeClient(
  sql: ReturnType<typeof nativeSql>,
  afterRpc?: (name: string) => Promise<void>,
) {
  const name = (s: string) => {
    if (!/^[a-z_]+$/.test(s)) throw new Error("Invalid test identifier");
    return `"${s}"`;
  };
  return {
    from(table: string) {
      let op = "select",
        columns = "*",
        values: Row = {};
      const filters: Array<[string, unknown]> = [];
      const run = async () => {
        const params: unknown[] = [];
        const p = (v: unknown) => {
          params.push(v);
          return `$${params.length}`;
        };
        const where = () =>
          filters.length
            ? ` WHERE ${filters.map(([k, v]) => `${name(k)}=${p(v)}`).join(" AND ")}`
            : "";
        let query: string;
        if (op === "select") query = `SELECT ${columns} FROM ${name(table)}${where()}`;
        else if (op === "update")
          query = `UPDATE ${name(table)} SET ${Object.entries(values)
            .map(([k, v]) => `${name(k)}=${p(v)}`)
            .join(",")}${where()} RETURNING ${columns}`;
        else
          query = `INSERT INTO ${name(table)}(${Object.keys(values).map(name).join(",")}) VALUES(${Object.values(values).map(p).join(",")}) RETURNING ${columns}`;
        try {
          return { data: await sql.unsafe(query, params as never), error: null };
        } catch (e) {
          return { data: null, error: { code: (e as { code?: string }).code, message: String(e) } };
        }
      };
      const b = {
        select(s = "*") {
          columns = s === "*" ? "*" : s.split(",").map(name).join(",");
          return b;
        },
        eq(k: string, v: unknown) {
          filters.push([k, v]);
          return b;
        },
        update(v: Row) {
          op = "update";
          values = v;
          return b;
        },
        insert(v: Row) {
          op = "insert";
          values = v;
          return b;
        },
        async maybeSingle() {
          const r = await run();
          return { ...r, data: r.data?.[0] ?? null };
        },
        async single() {
          return b.maybeSingle();
        },
        then(resolve: (r: unknown) => unknown, reject?: (e: unknown) => unknown) {
          return run().then(resolve, reject);
        },
      };
      return b;
    },
    async rpc(fn: string, args: Row) {
      try {
        const params = Object.values(args);
        const result = await sql.unsafe(
          `SELECT ${name(fn)}(${Object.keys(args)
            .map((k, i) => `${name(k)} => $${i + 1}`)
            .join(",")}) AS result`,
          params as never,
        );
        await afterRpc?.(fn);
        return { data: result[0]?.["result"], error: null };
      } catch (e) {
        return { data: null, error: { message: String(e) } };
      }
    },
  };
}
