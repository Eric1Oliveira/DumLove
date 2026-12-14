-- =====================================================================
-- DumLove — Esquema do banco (Supabase / PostgreSQL)
-- Execute uma vez no SQL Editor do seu projeto (Supabase → SQL Editor).
-- Cria tabelas, funções, políticas RLS e o bucket de Storage.
-- =====================================================================

create extension if not exists pgcrypto;

-- ------------------------- TABELAS -------------------------

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  avatar_url  text,
  created_at  timestamptz not null default now()
);

create table if not exists public.couples (
  id         uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  title      text,
  start_date date,
  cover_path text,
  created_at timestamptz not null default now()
);

-- Um usuário pertence a no máximo um casal (unique em user_id).
create table if not exists public.couple_members (
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  role      text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (couple_id, user_id),
  unique (user_id)
);

create table if not exists public.invitations (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  code        text not null unique,
  created_by  uuid not null references auth.users(id) on delete cascade,
  status      text not null default 'pending',  -- pending | accepted | revoked
  accepted_by uuid references auth.users(id),
  accepted_at timestamptz,
  created_at  timestamptz not null default now()
);

create table if not exists public.timeline_events (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  author_id   uuid not null references public.profiles(id) on delete cascade,
  title       text not null,
  description text,
  event_date  date not null,
  location    text,
  category    text,
  photos      jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now()
);

create table if not exists public.albums (
  id         uuid primary key default gen_random_uuid(),
  couple_id  uuid not null references public.couples(id) on delete cascade,
  title      text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.memories (
  id           uuid primary key default gen_random_uuid(),
  couple_id    uuid not null references public.couples(id) on delete cascade,
  author_id    uuid not null references public.profiles(id) on delete cascade,
  album_id     uuid references public.albums(id) on delete set null,
  caption      text,
  description  text,
  category     text,
  taken_on     date,
  storage_path text not null,
  created_at   timestamptz not null default now()
);

-- Datas especiais personalizadas (aniversários, namoro, casamento...) — recorrentes por padrão.
create table if not exists public.special_dates (
  id         uuid primary key default gen_random_uuid(),
  couple_id  uuid not null references public.couples(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title      text not null,
  the_date   date not null,
  recurring  boolean not null default true,
  kind       text,                 -- namoro | aniversario | casamento | noivado | outro
  note       text,
  created_at timestamptz not null default now()
);

-- Planos do casal: presentes (gift) e lugares/passeios/viagens (place).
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
  for_whom    text,                -- presentes: para quem
  place_kind  text,                -- lugares: passeio | viagem | restaurante | outro
  location    text,
  target_date date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Lousa compartilhada: cada traço persistido (reabre como ficou); o tempo real usa broadcast.
create table if not exists public.canvas_strokes (
  id         uuid primary key default gen_random_uuid(),
  couple_id  uuid not null references public.couples(id) on delete cascade,
  author_id  uuid not null references public.profiles(id) on delete cascade,
  color      text not null,
  width      real not null,
  points     jsonb not null,       -- [[x,y],...] normalizados 0..1
  created_at timestamptz not null default now()
);

create index if not exists idx_timeline_couple  on public.timeline_events(couple_id, event_date desc);
create index if not exists idx_memories_couple   on public.memories(couple_id, created_at desc);
create index if not exists idx_albums_couple      on public.albums(couple_id);
create index if not exists idx_special_couple     on public.special_dates(couple_id);
create index if not exists idx_plan_couple        on public.plan_items(couple_id, kind, created_at desc);
create index if not exists idx_canvas_couple      on public.canvas_strokes(couple_id, created_at);

-- ------------------------- FUNÇÕES -------------------------

-- É membro deste casal? (security definer evita recursão nas políticas)
create or replace function public.is_member(cid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists(select 1 from public.couple_members m where m.couple_id = cid and m.user_id = auth.uid());
$$;

-- Compartilho casal com este usuário?
create or replace function public.shares_couple(target uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists(
    select 1 from public.couple_members me
    join public.couple_members other on me.couple_id = other.couple_id
    where me.user_id = auth.uid() and other.user_id = target
  );
$$;

-- Aceitar convite: entra no casal com segurança (roda como dono, ignora RLS).
create or replace function public.redeem_invitation(invite_code text)
returns uuid language plpgsql security definer set search_path = public as $
declare inv public.invitations; u uuid := auth.uid(); target_couple uuid;
begin
  if u is null then raise exception 'not authenticated'; end if;

  -- Descobre o casal e serializa resgates concorrentes do mesmo convite/casal.
  select couple_id into target_couple
    from public.invitations
    where code = invite_code and status = 'pending'
    limit 1;
  if not found then raise exception 'convite invalido ou ja utilizado'; end if;

  perform 1 from public.couples where id = target_couple for update;

  -- Revalida depois do lock: outro resgate pode ter consumido o convite.
  select * into inv
    from public.invitations
    where code = invite_code and couple_id = target_couple and status = 'pending'
    limit 1
    for update;
  if not found then raise exception 'convite invalido ou ja utilizado'; end if;

  if inv.created_by = u then raise exception 'voce nao pode aceitar o proprio convite'; end if;
  if exists(select 1 from public.couple_members where user_id = u) then raise exception 'voce ja faz parte de um casal'; end if;
  if (select count(*) from public.couple_members where couple_id = inv.couple_id) >= 2 then raise exception 'este casal ja esta completo'; end if;

  insert into public.couple_members(couple_id, user_id, role) values (inv.couple_id, u, 'member');
  update public.invitations set status = 'accepted', accepted_by = u, accepted_at = now() where id = inv.id;
  return inv.couple_id;
end;
$;

-- Validação de caminho no Storage (casal ou avatar do próprio usuário).
create or replace function public.couple_media_ok(obj_name text)
returns boolean language plpgsql security definer set search_path = public stable as $$
declare seg text[]; cid uuid;
begin
  seg := string_to_array(obj_name, '/');
  if seg[1] = 'avatars' then
    return seg[2] = auth.uid()::text;
  end if;
  begin cid := seg[1]::uuid; exception when others then return false; end;
  return public.is_member(cid);
end;
$$;

-- Avatar de quem está no mesmo casal (só leitura: usado apenas em media_select).
create or replace function public.partner_avatar_ok(obj_name text)
returns boolean language sql security definer set search_path = public stable as $$
  select split_part(obj_name, '/', 1) = 'avatars' and exists(
    select 1 from public.couple_members me
    join public.couple_members other on me.couple_id = other.couple_id
    where me.user_id = auth.uid() and other.user_id::text = split_part(obj_name, '/', 2)
  );
$$;

-- ------------------------- RLS -------------------------

alter table public.profiles        enable row level security;
alter table public.couples         enable row level security;
alter table public.couple_members  enable row level security;
alter table public.invitations     enable row level security;
alter table public.timeline_events enable row level security;
alter table public.albums          enable row level security;
alter table public.memories        enable row level security;
alter table public.special_dates   enable row level security;
alter table public.plan_items      enable row level security;
alter table public.canvas_strokes  enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_couple(id));
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- couples
create policy couples_select on public.couples for select to authenticated
  using (public.is_member(id) or created_by = auth.uid());
create policy couples_insert on public.couples for insert to authenticated
  with check (created_by = auth.uid());
create policy couples_update on public.couples for update to authenticated
  using (public.is_member(id)) with check (public.is_member(id));
create policy couples_delete on public.couples for delete to authenticated
  using (created_by = auth.uid());

-- couple_members
create policy cm_select on public.couple_members for select to authenticated
  using (public.is_member(couple_id));
create policy cm_insert on public.couple_members for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.couples c where c.id = couple_id and c.created_by = auth.uid()));
create policy cm_delete on public.couple_members for delete to authenticated
  using (user_id = auth.uid());

-- invitations
create policy inv_select on public.invitations for select to authenticated
  using (public.is_member(couple_id));
create policy inv_insert on public.invitations for insert to authenticated
  with check (public.is_member(couple_id) and created_by = auth.uid());
create policy inv_update on public.invitations for update to authenticated
  using (public.is_member(couple_id)) with check (public.is_member(couple_id));
create policy inv_delete on public.invitations for delete to authenticated
  using (public.is_member(couple_id));

-- timeline_events
create policy tl_select on public.timeline_events for select to authenticated
  using (public.is_member(couple_id));
create policy tl_insert on public.timeline_events for insert to authenticated
  with check (public.is_member(couple_id) and author_id = auth.uid());
create policy tl_update on public.timeline_events for update to authenticated
  using (public.is_member(couple_id) and author_id = auth.uid())
  with check (public.is_member(couple_id) and author_id = auth.uid());
create policy tl_delete on public.timeline_events for delete to authenticated
  using (public.is_member(couple_id) and author_id = auth.uid());

-- albums (qualquer membro gerencia)
create policy alb_select on public.albums for select to authenticated using (public.is_member(couple_id));
create policy alb_insert on public.albums for insert to authenticated with check (public.is_member(couple_id));
create policy alb_update on public.albums for update to authenticated using (public.is_member(couple_id)) with check (public.is_member(couple_id));
create policy alb_delete on public.albums for delete to authenticated using (public.is_member(couple_id));

-- memories
create policy mem_select on public.memories for select to authenticated
  using (public.is_member(couple_id));
create policy mem_insert on public.memories for insert to authenticated
  with check (public.is_member(couple_id) and author_id = auth.uid());
create policy mem_update on public.memories for update to authenticated
  using (public.is_member(couple_id) and author_id = auth.uid())
  with check (public.is_member(couple_id) and author_id = auth.uid());
create policy mem_delete on public.memories for delete to authenticated
  using (public.is_member(couple_id) and author_id = auth.uid());

-- special_dates (qualquer membro gerencia as datas do casal)
create policy sd_select on public.special_dates for select to authenticated using (public.is_member(couple_id));
create policy sd_insert on public.special_dates for insert to authenticated with check (public.is_member(couple_id) and created_by = auth.uid());
create policy sd_update on public.special_dates for update to authenticated using (public.is_member(couple_id)) with check (public.is_member(couple_id));
create policy sd_delete on public.special_dates for delete to authenticated using (public.is_member(couple_id));

-- plan_items (presentes e lugares — qualquer membro gerencia)
create policy pi_select on public.plan_items for select to authenticated using (public.is_member(couple_id));
create policy pi_insert on public.plan_items for insert to authenticated with check (public.is_member(couple_id) and created_by = auth.uid());
create policy pi_update on public.plan_items for update to authenticated using (public.is_member(couple_id)) with check (public.is_member(couple_id));
create policy pi_delete on public.plan_items for delete to authenticated using (public.is_member(couple_id));

-- canvas_strokes (lousa compartilhada — qualquer membro desenha, desfaz ou limpa)
create policy cs_select on public.canvas_strokes for select to authenticated using (public.is_member(couple_id));
create policy cs_insert on public.canvas_strokes for insert to authenticated with check (public.is_member(couple_id) and author_id = auth.uid());
create policy cs_delete on public.canvas_strokes for delete to authenticated using (public.is_member(couple_id));

-- ------------------------- GRANTS -------------------------

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.is_member(uuid)            to authenticated;
grant execute on function public.shares_couple(uuid)        to authenticated;
grant execute on function public.redeem_invitation(text)    to authenticated;
grant execute on function public.couple_media_ok(text)      to authenticated;
grant execute on function public.partner_avatar_ok(text)    to authenticated;

-- ------------------------- STORAGE -------------------------

insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;

create policy media_select on storage.objects for select to authenticated
  using (bucket_id = 'media' and (public.couple_media_ok(name) or public.partner_avatar_ok(name)));
create policy media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.couple_media_ok(name));
create policy media_update on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.couple_media_ok(name))
  with check (bucket_id = 'media' and public.couple_media_ok(name));
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.couple_media_ok(name));

-- Fim.
