INSERT INTO public.site_settings (key, value, group_name, label, is_public) VALUES
  ('system.maintenance_mode', to_jsonb('false'::text), 'sistema', 'Modo manutenção (mostra aviso no site)', true),
  ('system.maintenance_message', to_jsonb('Estamos em manutenção rápida. Algumas áreas podem ficar indisponíveis.'::text), 'sistema', 'Mensagem de manutenção', true),
  ('flags.checkout_enabled', to_jsonb('true'::text), 'sistema', 'Finalização de compra habilitada', true),
  ('flags.sms_enabled', to_jsonb('true'::text), 'sistema', 'Compra de SMS habilitada', true),
  ('flags.referral_enabled', to_jsonb('true'::text), 'sistema', 'Programa de indicação habilitado', true)
ON CONFLICT (key) DO NOTHING;