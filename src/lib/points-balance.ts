/** Leitura de pontos do cliente: dono vem da sessão no servidor, só um ambiente, soma de todos os lançamentos. */
type PageQuery = PromiseLike<{ data: Array<{ points: number }> | null; error: unknown }>;
type PointsDb = {
  from: (t: "loyalty_points_ledger") => {
    select: (c: "points") => {
      eq: (
        k: "user_id",
        v: string,
      ) => {
        eq: (
          k: "environment",
          v: string,
        ) => { order: (c: "id") => { range: (a: number, b: number) => PageQuery } };
      };
    };
  };
};

export const POINTS_PAGE = 1000;

/** Soma paginada (sem teto de 200). Mesma regra de antes: saldo = soma de `points` (créditos positivos, débitos negativos). */
export async function sumCustomerPoints(
  db: PointsDb,
  userId: string,
  environment = "production",
): Promise<number> {
  let total = 0;
  for (let from = 0; ; from += POINTS_PAGE) {
    const { data, error } = await db
      .from("loyalty_points_ledger")
      .select("points")
      .eq("user_id", userId)
      .eq("environment", environment)
      .order("id")
      .range(from, from + POINTS_PAGE - 1);
    if (error) throw new Error("Não foi possível calcular seus pontos.");
    const rows = data ?? [];
    for (const r of rows) total += r.points;
    if (rows.length < POINTS_PAGE) return total;
  }
}
