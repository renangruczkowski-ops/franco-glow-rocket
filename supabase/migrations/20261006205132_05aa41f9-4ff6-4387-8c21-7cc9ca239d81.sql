alter table public.bm_stock add column if not exists notion_page_id text;
create unique index if not exists bm_stock_notion_page_id_key on public.bm_stock(notion_page_id) where notion_page_id is not null;
alter table public.bm_stock add column if not exists notion_synced_at timestamptz;

create table if not exists public.notion_sync_runs (
  id uuid primary key default gen_random_uuid(),
  trigger_kind text not null,
  actor_user_id uuid,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running',
  added int not null default 0,
  updated int not null default 0,
  removed int not null default 0,
  conflicts int not null default 0,
  error text,
  summary jsonb not null default '{}'::jsonb
);
grant select, insert, update on public.notion_sync_runs to service_role;
alter table public.notion_sync_runs enable row level security;

create table if not exists public.notion_sync_conflicts (
  id uuid primary key default gen_random_uuid(),
  notion_page_id text,
  notion_title text,
  bm_stock_id uuid,
  reason text not null,
  payload jsonb not null default '{}'::jsonb,
  resolved boolean not null default false,
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.notion_sync_conflicts to service_role;
alter table public.notion_sync_conflicts enable row level security;