-- Data de criação da BM: passa a aceitar também 03/06/2026 e 2026-06-03, além de "3 de jun de 2026".
-- Datas inválidas (32/02/2026, 2026-02-30, 2025-02-29, mês 13, ano fora de 1990-2100) continuam sem data.
CREATE OR REPLACE FUNCTION public.inventory_unit_created_on(p jsonb)
 RETURNS date
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $f$
DECLARE
  v text;
  m text[];
  mo int;
  d date;
  y int;
BEGIN
  v := lower(coalesce(p->>'value', p::text));
  IF v IS NULL OR btrim(v) = '' THEN
    RETURN NULL;
  END IF;

  -- 1) Formato original: "3 de jun de 2026" (mês abreviado em português).
  m := regexp_match(v, '(^|[^0-9])(\d{1,2}) de ([a-zç]{3})[a-zç]*\.? de (\d{4})([^0-9]|$)');
  IF m IS NOT NULL THEN
    mo := array_position(ARRAY['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'], m[3]);
    y := m[4]::int;
    IF mo IS NOT NULL AND y BETWEEN 1990 AND 2100 THEN
      BEGIN
        d := make_date(y, mo, m[2]::int);
        IF d IS NOT NULL THEN RETURN d; END IF;
      EXCEPTION WHEN others THEN NULL;
      END;
    END IF;
  END IF;

  -- 2) ISO: "2026-06-03".
  m := regexp_match(v, '(^|[^0-9])(\d{4})-(\d{1,2})-(\d{1,2})([^0-9]|$)');
  IF m IS NOT NULL THEN
    y := m[2]::int;
    IF y BETWEEN 1990 AND 2100 THEN
      BEGIN
        d := make_date(y, m[3]::int, m[4]::int);
        IF d IS NOT NULL THEN RETURN d; END IF;
      EXCEPTION WHEN others THEN NULL;
      END;
    END IF;
  END IF;

  -- 3) Brasileiro: "03/06/2026" (dia, mês, ano).
  m := regexp_match(v, '(^|[^0-9])(\d{1,2})/(\d{1,2})/(\d{4})([^0-9]|$)');
  IF m IS NOT NULL THEN
    y := m[4]::int;
    IF y BETWEEN 1990 AND 2100 THEN
      BEGIN
        d := make_date(y, m[3]::int, m[2]::int);
        IF d IS NOT NULL THEN RETURN d; END IF;
      EXCEPTION WHEN others THEN NULL;
      END;
    END IF;
  END IF;

  RETURN NULL;
END
$f$;
REVOKE ALL ON FUNCTION public.inventory_unit_created_on(jsonb) FROM PUBLIC, anon, authenticated;