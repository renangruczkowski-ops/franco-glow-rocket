import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Cobertura do Proxy Residencial vinda do fornecedor (GET /residential/geo), com cache de 24h.
// Somente leitura; nenhum preço ou custo do fornecedor é exposto.

type GeoState = { name: string; cities: string[] };
type GeoCountry = { code: string; name: string; asns: number; states: GeoState[] };

const PT = new Intl.DisplayNames(["pt-BR"], { type: "region" });
function ptName(code: string, fallback: string) {
  try {
    return /^[a-z]{2}$/i.test(code) ? (PT.of(code.toUpperCase()) ?? fallback) : fallback;
  } catch {
    return fallback;
  }
}

async function loadGeo(): Promise<{ countries: GeoCountry[]; fetched_at: string }> {
  const { cachedGet, proxyBrFromEnv } = await import("@/lib/proxybr.server");
  const r = await cachedGet<{ countries: GeoCountry[] }>(
    "residential/geo:compact",
    86_400,
    async () => {
      const client = await proxyBrFromEnv();
      const body = (await client.residentialGeo()) as { data?: { countries?: unknown[] } };
      const list = Array.isArray(body?.data?.countries) ? body.data.countries : [];
      const countries = list.flatMap((raw) => {
        const c = raw as Record<string, unknown>;
        const code = typeof c["code"] === "string" ? c["code"].toLowerCase() : "";
        if (!/^[a-z]{2}$/.test(code)) return [];
        const states = (Array.isArray(c["states"]) ? c["states"] : []).map((s) => {
          const st = s as Record<string, unknown>;
          return {
            name: String(st["name"] ?? ""),
            cities: (Array.isArray(st["cities"]) ? st["cities"] : [])
              .map((x) => String((x as Record<string, unknown>)["name"] ?? ""))
              .filter(Boolean),
          };
        });
        return [
          {
            code,
            name: ptName(code, String(c["name"] ?? code)),
            asns: Array.isArray(c["asns"]) ? c["asns"].length : 0,
            states,
          },
        ];
      });
      return { countries };
    },
  );
  return { countries: r.body.countries ?? [], fetched_at: r.fetched_at };
}

/** Lista de países residenciais (resumo) para busca e seleção na página Proxy. */
export const getResidentialCoverage = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { countries, fetched_at } = await loadGeo();
    return {
      ok: true as const,
      fetched_at,
      countries: countries
        .map((c) => ({
          code: c.code,
          name: c.name,
          states: c.states.length,
          cities: c.states.reduce((n, s) => n + s.cities.length, 0),
          asns: c.asns,
        }))
        .sort((a, b) =>
          a.code === "br" ? -1 : b.code === "br" ? 1 : a.name.localeCompare(b.name, "pt-BR"),
        ),
    };
  } catch {
    return { ok: false as const, fetched_at: null, countries: [] };
  }
});

/** Estados e cidades de um país residencial. */
export const getResidentialCountry = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ code: z.string().regex(/^[a-z]{2}$/) }).parse(d))
  .handler(async ({ data }) => {
    try {
      const { countries } = await loadGeo();
      const c = countries.find((x) => x.code === data.code);
      if (!c) return { ok: false as const, states: [] };
      return {
        ok: true as const,
        states: c.states.map((s) => ({
          name: s.name,
          cities: s.cities.slice(0, 200),
          total: s.cities.length,
        })),
      };
    } catch {
      return { ok: false as const, states: [] };
    }
  });
