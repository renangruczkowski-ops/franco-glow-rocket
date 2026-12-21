CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('purge-analytics-events-daily', '17 6 * * *', $$SELECT public.purge_analytics_events(180)$$);
REVOKE EXECUTE ON FUNCTION public.purge_analytics_events(integer) FROM PUBLIC, anon, authenticated;