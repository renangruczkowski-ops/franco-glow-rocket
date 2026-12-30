import postgres from "postgres";
export const panelSql = () =>
  postgres({
    host: "/tmp/proxy-native/socket",
    port: 55439,
    database: "proxy_panel_isolated",
    username: "lovable",
    password: "",
    ssl: false,
    max: 1,
  });
type Row = Record<string, unknown>;
export function panelClient(sql: ReturnType<typeof panelSql>, userId?: string) {
  const name = (s: string) => {
    if (!/^[a-z_]+$/.test(s)) throw new Error("Invalid identifier");
    return `"${s}"`;
  };
  return {
    from(table: string) {
      let columns = "*",
        operation = "select",
        values: Row = {},
        ordering = "",
        maximum = "";
      const filters: Array<[string, unknown, string]> = [];
      const run = async () => {
        const params: unknown[] = [];
        const parameter = (v: unknown) => {
          params.push(v);
          return `$${params.length}`;
        };
        const where = filters.length
          ? ` WHERE ${filters.map(([k, v, op]) => (op === "in" ? `${name(k)}=ANY(${parameter(v)})` : `${name(k)}=${parameter(v)}`)).join(" AND ")}`
          : "";
        let query = `SELECT ${columns} FROM ${name(table)}${where}${ordering}${maximum}`;
        if (operation === "update")
          query = `UPDATE ${name(table)} SET ${Object.entries(values)
            .map(([k, v]) => `${name(k)}=${parameter(v)}`)
            .join(",")}${where} RETURNING ${columns}`;
        if (operation === "insert")
          query = `INSERT INTO ${name(table)}(${Object.keys(values).map(name).join(",")}) VALUES(${Object.values(values).map(parameter).join(",")}) RETURNING ${columns}`;
        try {
          const rows = userId
            ? await sql.begin(async (tx) => {
                await tx.unsafe("SET LOCAL ROLE authenticated");
                await tx`SELECT set_config('request.jwt.claim.sub',${userId},true)`;
                return tx.unsafe(query, params as never);
              })
            : await sql.unsafe(query, params as never);
          return { data: rows, error: null };
        } catch (e) {
          return { data: null, error: { message: String(e) } };
        }
      };
      const b = {
        select(s = "*") {
          columns = s === "*" ? "*" : s.split(",").map(name).join(",");
          return b;
        },
        eq(k: string, v: unknown) {
          filters.push([k, v, "eq"]);
          return b;
        },
        in(k: string, v: unknown[]) {
          filters.push([k, v, "in"]);
          return b;
        },
        order(k: string, o?: { ascending?: boolean }) {
          ordering = ` ORDER BY ${name(k)} ${o?.ascending === false ? "DESC" : "ASC"}`;
          return b;
        },
        limit(n: number) {
          maximum = ` LIMIT ${Math.max(0, Math.floor(n))}`;
          return b;
        },
        update(v: Row) {
          operation = "update";
          values = v;
          return b;
        },
        insert(v: Row) {
          operation = "insert";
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
        const r = await sql.unsafe(
          `SELECT ${name(fn)}(${Object.keys(args)
            .map((k, i) => `${name(k)} => $${i + 1}`)
            .join(",")}) AS result`,
          Object.values(args) as never,
        );
        return { data: r[0]?.["result"], error: null };
      } catch (e) {
        return { data: null, error: { message: String(e) } };
      }
    },
  };
}
