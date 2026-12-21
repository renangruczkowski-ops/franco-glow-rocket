ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS assigned_to uuid;

CREATE TABLE IF NOT EXISTS public.customer_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  body text not null,
  author_user_id uuid not null,
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS customer_notes_user_idx ON public.customer_notes(user_id, created_at desc);
GRANT ALL ON public.customer_notes TO service_role;
ALTER TABLE public.customer_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Customer notes denied to clients" ON public.customer_notes FOR SELECT TO authenticated USING (false);

CREATE TABLE IF NOT EXISTS public.customer_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  tag text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (user_id, tag)
);
GRANT ALL ON public.customer_tags TO service_role;
ALTER TABLE public.customer_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Customer tags denied to clients" ON public.customer_tags FOR SELECT TO authenticated USING (false);

CREATE TABLE IF NOT EXISTS public.support_quick_replies (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
GRANT SELECT ON public.support_quick_replies TO authenticated;
GRANT ALL ON public.support_quick_replies TO service_role;
ALTER TABLE public.support_quick_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Quick replies denied to clients" ON public.support_quick_replies FOR SELECT TO authenticated USING (false);
CREATE TRIGGER support_quick_replies_set_updated_at BEFORE UPDATE ON public.support_quick_replies FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.role_permissions (role, permission)
SELECT r::app_role, p FROM (VALUES ('super_admin'),('admin')) AS roles(r), (VALUES ('support:read'),('support:write'),('customers:notes')) AS perms(p)
ON CONFLICT DO NOTHING;