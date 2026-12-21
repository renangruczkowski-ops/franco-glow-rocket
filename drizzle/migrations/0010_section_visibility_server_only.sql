DROP POLICY IF EXISTS "Visibility is public" ON public.section_visibility;
REVOKE ALL ON public.section_visibility FROM anon, authenticated;
GRANT ALL ON public.section_visibility TO service_role;