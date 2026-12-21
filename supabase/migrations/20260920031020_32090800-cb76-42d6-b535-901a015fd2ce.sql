insert into public.site_settings (key, value, group_name, label, is_public) values
  ('store.best_sellers', '""'::jsonb, 'loja', 'Mais vendidos (IDs dos produtos separados por vírgula)', true),
  ('sms.provider_status', '"inactive"'::jsonb, 'sms', 'Status da operadora de SMS (active/inactive)', true),
  ('sms.services', '""'::jsonb, 'sms', 'Serviços de SMS (separados por vírgula)', true),
  ('sms.countries', '""'::jsonb, 'sms', 'Países de SMS (separados por vírgula)', true)
on conflict (key) do nothing;