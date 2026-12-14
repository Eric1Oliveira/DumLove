-- =====================================================================
-- DumLove — Migração: Planos (presentes/lugares), Datas especiais e Lousa.
-- Rode UMA vez no SQL Editor do Supabase SE você já tinha executado o
-- schema.sql antes. Em projetos novos, basta o schema.sql (já inclui tudo).
-- É seguro rodar novamente: usa IF NOT EXISTS e DROP POLICY IF EXISTS.
-- =====================================================================

-- ------------------------- TABELAS -------------------------

create table if not exists public.special_dates (
  id         uuid primary key default gen_random_uuid(),
  couple_id  uuid not null references public.couples(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title      text not null,
  the_date   date not null,
  recurring  boolean not null default true,
  kind       text,
  note       text,
  created_at timestamptz not null default now()
);

create table if not exists public.plan_items (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  created_by  uuid not null references public.profiles(id) on delete cascade,
  kind        text not null,       -- gift | place
  title       text not null,
  notes       text,
  link        text,
  cover_path  text,
  price       numeric(12,2),
  status      text not null default 'idea',  -- idea | done
  favorite    boolean not null default false,
  for_whom    text,
  place_kind  text,                -- passeio | viagem | restaurante | outro
  location    text,
  target_date date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.canvas_strokes (
  id         uuid primary key default gen_random_uuid(),
  couple_id  uuid not null references public.couples(id) on delete cascade,
  author_id  uuid not null references public.profiles(id) on delete cascade,
  color      text not null,
  width      real not null,
  points     jsonb not null,       -- [[x,y],...] normalizados 0..1
  created_at timestamptz not null default now()
);

create index if not exists idx_special_couple on public.special_dates(couple_id);
create index if not exists idx_plan_couple    on public.plan_items(couple_id, kind, created_at desc);
create index if not exists idx_canvas_couple   on public.canvas_strokes(couple_id, created_at);

-- ------------------------- RLS -------------------------

alter table public.special_dates   enable row level security;
alter table public.plan_items      enable row level security;
alter table public.canvas_strokes  enable row level security;

drop policy if exists sd_select on public.special_dates;
drop policy if exists sd_insert on public.special_dates;
drop policy if exists sd_update on public.special_dates;
drop policy if exists sd_delete on public.special_dates;
create policy sd_select on public.special_dates for select to authenticated using (public.is_member(couple_id));
create policy sd_insert on public.special_dates for insert to authenticated with check (public.is_member(couple_id) and created_by = auth.uid());
create policy sd_update on public.special_dates for update to authenticated using (public.is_member(couple_id)) with check (public.is_member(couple_id));
create policy sd_delete on public.special_dates for delete to authenticated using (public.is_member(couple_id));

drop policy if exists pi_select on public.plan_items;
drop policy if exists pi_insert on public.plan_items;
drop policy if exists pi_update on public.plan_items;
drop policy if exists pi_delete on public.plan_items;
create policy pi_select on public.plan_items for select to authenticated using (public.is_member(couple_id));
create policy pi_insert on public.plan_items for insert to authenticated with check (public.is_member(couple_id) and created_by = auth.uid());
create policy pi_update on public.plan_items for update to authenticated using (public.is_member(couple_id)) with check (public.is_member(couple_id));
create policy pi_delete on public.plan_items for delete to authenticated using (public.is_member(couple_id));

drop policy if exists cs_select on public.canvas_strokes;
drop policy if exists cs_insert on public.canvas_strokes;
drop policy if exists cs_delete on public.canvas_strokes;
create policy cs_select on public.canvas_strokes for select to authenticated using (public.is_member(couple_id));
create policy cs_insert on public.canvas_strokes for insert to authenticated with check (public.is_member(couple_id) and author_id = auth.uid());
create policy cs_delete on public.canvas_strokes for delete to authenticated using (public.is_member(couple_id));

-- ------------------------- GRANTS -------------------------

grant select, insert, update, delete on public.special_dates  to authenticated;
grant select, insert, update, delete on public.plan_items     to authenticated;
grant select, insert, update, delete on public.canvas_strokes to authenticated;

-- A lousa em tempo real usa Realtime Broadcast (não exige ativar replicação).
-- Fim.
