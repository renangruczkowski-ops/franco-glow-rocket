REVOKE EXECUTE ON FUNCTION public.purge_analytics_events(INT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.purge_analytics_events(INT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.purge_analytics_events(INT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.purge_analytics_events(INT) TO service_role;