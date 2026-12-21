-- P2.4 Atividades de segurança: gravação própria
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='security_activities'
      AND policyname='Users can record their own security activity'
  ) THEN
    CREATE POLICY "Users can record their own security activity"
      ON public.security_activities FOR INSERT TO authenticated
      WITH CHECK (user_id = auth.uid());
  END IF;
END $$;

GRANT SELECT, INSERT ON public.security_activities TO authenticated;
GRANT ALL ON public.security_activities TO service_role;

CREATE INDEX IF NOT EXISTS security_activities_user_created_idx
  ON public.security_activities (user_id, created_at DESC);

-- ROLLBACK (manual):
-- DROP POLICY IF EXISTS "Users can record their own security activity" ON public.security_activities;
-- REVOKE INSERT ON public.security_activities FROM authenticated;
-- DROP INDEX IF EXISTS public.security_activities_user_created_idx;
