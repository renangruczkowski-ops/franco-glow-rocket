DROP POLICY IF EXISTS "No client access to proxy plans" ON public.proxy_plans;
CREATE POLICY "No client access to proxy plans" ON public.proxy_plans FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "No client access to proxy purposes" ON public.proxy_purposes;
CREATE POLICY "No client access to proxy purposes" ON public.proxy_purposes FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);