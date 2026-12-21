insert into public.site_settings (key, value, label)
values ('notion_sync', '{"paused": false, "last_success_at": null}'::jsonb, 'Sincronização Notion → BMs')
on conflict (key) do nothing;