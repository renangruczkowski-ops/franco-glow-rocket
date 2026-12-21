create table public.bm_stock (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text,
  price_cents bigint,
  info text not null default '',
  visible boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select on public.bm_stock to anon;
grant all on public.bm_stock to service_role;

alter table public.bm_stock enable row level security;

create policy "BMs visíveis para o público"
  on public.bm_stock for select to anon
  using (visible = true);

create trigger bm_stock_updated_at
  before update on public.bm_stock
  for each row execute function set_updated_at();