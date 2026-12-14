-- =====================================================================
-- Planning chatters : schéma Supabase
-- À coller tel quel dans Supabase > SQL Editor > New query > Run.
-- Fuseau de référence de l'agence : Europe/Paris (modifiable plus bas).
-- =====================================================================

create extension if not exists btree_gist;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '',
  role        text not null default 'chatter' check (role in ('admin', 'chatter')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.creators (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  color       text not null default '#6366f1',
  notes       text not null default '',
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.shifts (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.creators (id) on delete cascade,
  chatter_id  uuid references public.profiles (id) on delete set null,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  revenue     numeric(10, 2) check (revenue is null or revenue >= 0),
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  constraint shift_duration check (ends_at > starts_at and ends_at - starts_at <= interval '16 hours'),
  -- Un chatter ne peut pas avoir deux shifts qui se chevauchent.
  constraint no_chatter_overlap exclude using gist (
    chatter_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (chatter_id is not null)
);

create index shifts_starts_at_idx on public.shifts (starts_at);
create index shifts_chatter_idx on public.shifts (chatter_id, starts_at);

-- Disponibilités hebdomadaires récurrentes (heure de Paris).
-- weekday : 1 = lundi ... 7 = dimanche (ISO). end_time peut valoir 24:00.
create table public.availabilities (
  id          uuid primary key default gen_random_uuid(),
  chatter_id  uuid not null references public.profiles (id) on delete cascade,
  weekday     smallint not null check (weekday between 1 and 7),
  start_time  time not null,
  end_time    time not null,
  constraint availability_order check (end_time > start_time)
);

create index availabilities_chatter_idx on public.availabilities (chatter_id, weekday);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

create or replace function public.app_tz() returns text
language sql immutable as $$ select 'Europe/Paris' $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and active
  );
$$;

-- Création automatique du profil à chaque nouvel utilisateur.
-- Le tout premier compte créé devient admin, les suivants chatters.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    case when exists (select 1 from public.profiles) then 'chatter' else 'admin' end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Sécurité (Row Level Security)
-- ---------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.creators       enable row level security;
alter table public.shifts         enable row level security;
alter table public.availabilities enable row level security;

-- profiles : chacun voit le sien, l'admin voit et modifie tout.
create policy profiles_select on public.profiles for select
  using (id = auth.uid() or public.is_admin());
create policy profiles_admin_write on public.profiles for update
  using (public.is_admin()) with check (public.is_admin());

-- creators : lisibles par tout utilisateur connecté, modifiables par l'admin.
create policy creators_select on public.creators for select
  using (auth.uid() is not null);
create policy creators_admin_all on public.creators for all
  using (public.is_admin()) with check (public.is_admin());

-- shifts : le chatter voit les siens, l'admin gère tout.
-- Le chatter ne modifie rien directement : il déclare son CA via report_shift_revenue().
create policy shifts_select on public.shifts for select
  using (chatter_id = auth.uid() or public.is_admin());
create policy shifts_admin_all on public.shifts for all
  using (public.is_admin()) with check (public.is_admin());

-- availabilities : le chatter gère les siennes, l'admin voit tout.
create policy availabilities_select on public.availabilities for select
  using (chatter_id = auth.uid() or public.is_admin());
create policy availabilities_own_write on public.availabilities for all
  using (chatter_id = auth.uid() or public.is_admin())
  with check (chatter_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------
-- Déclaration du CA d'un shift par le chatter (après la fin du shift)
-- ---------------------------------------------------------------------

create or replace function public.report_shift_revenue(p_shift_id uuid, p_revenue numeric)
returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.shifts;
begin
  select * into s from public.shifts where id = p_shift_id;
  if not found then raise exception 'Shift introuvable'; end if;
  if p_revenue is null or p_revenue < 0 then raise exception 'Montant invalide'; end if;

  if public.is_admin() then
    update public.shifts set revenue = p_revenue where id = p_shift_id;
    return;
  end if;

  if s.chatter_id is distinct from auth.uid() then
    raise exception 'Ce shift ne t''appartient pas';
  end if;
  if s.starts_at > now() then
    raise exception 'Le shift n''a pas encore commencé';
  end if;
  if s.revenue is not null then
    raise exception 'CA déjà déclaré : demande à l''admin de le corriger';
  end if;

  update public.shifts set revenue = p_revenue where id = p_shift_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Statistiques chatters (30 derniers jours, shifts terminés avec CA déclaré)
-- ---------------------------------------------------------------------

create or replace function public.chatter_stats(p_days int default 30)
returns table (
  chatter_id        uuid,
  full_name         text,
  active            boolean,
  shifts_done       bigint,
  hours_done        numeric,
  revenue           numeric,
  revenue_per_hour  numeric,
  missing_reports   bigint,
  upcoming_shifts   bigint
)
language sql stable security definer set search_path = public as $$
  select
    p.id,
    p.full_name,
    p.active,
    count(s.id) filter (where s.revenue is not null),
    round(coalesce(sum(extract(epoch from s.ends_at - s.starts_at) / 3600)
      filter (where s.revenue is not null), 0)::numeric, 1),
    coalesce(sum(s.revenue), 0),
    round(sum(s.revenue) / nullif(sum(extract(epoch from s.ends_at - s.starts_at) / 3600)
      filter (where s.revenue is not null), 0)::numeric, 2),
    count(s.id) filter (where s.revenue is null),
    (select count(*) from public.shifts u where u.chatter_id = p.id and u.starts_at > now())
  from public.profiles p
  left join public.shifts s
    on s.chatter_id = p.id
   and s.ends_at <= now()
   and s.ends_at > now() - make_interval(days => p_days)
  where p.role = 'chatter' and public.is_admin()
  group by p.id, p.full_name, p.active;
$$;

-- ---------------------------------------------------------------------
-- Suggestions de chatters pour un shift donné, du meilleur au moins bon.
-- Ordre : libre (pas d'autre shift) > disponible (selon ses dispos)
--       > CA/h sur cette créatrice > CA/h global (60 derniers jours).
-- ---------------------------------------------------------------------

create or replace function public.suggest_chatters(p_shift_id uuid)
returns table (
  chatter_id             uuid,
  full_name              text,
  is_busy                boolean,
  is_available           boolean,
  rph_creator            numeric,
  hours_creator          numeric,
  rph_global             numeric,
  hours_global           numeric
)
language plpgsql stable security definer set search_path = public as $$
declare
  s          public.shifts;
  local_start timestamp;
  local_end   timestamp;
  wd          smallint;
  crosses     boolean;
begin
  if not public.is_admin() then raise exception 'Réservé à l''admin'; end if;

  select * into s from public.shifts where id = p_shift_id;
  if not found then raise exception 'Shift introuvable'; end if;

  local_start := s.starts_at at time zone public.app_tz();
  local_end   := s.ends_at   at time zone public.app_tz();
  wd          := extract(isodow from local_start);
  crosses     := local_end::date > local_start::date;

  return query
  with perf as (
    select
      x.chatter_id,
      sum(extract(epoch from x.ends_at - x.starts_at) / 3600) as hours,
      sum(x.revenue) as rev,
      sum(extract(epoch from x.ends_at - x.starts_at) / 3600) filter (where x.creator_id = s.creator_id) as hours_c,
      sum(x.revenue) filter (where x.creator_id = s.creator_id) as rev_c
    from public.shifts x
    where x.revenue is not null
      and x.ends_at <= now()
      and x.ends_at > now() - interval '60 days'
    group by x.chatter_id
  )
  select
    p.id,
    p.full_name,
    exists (
      select 1 from public.shifts o
      where o.chatter_id = p.id and o.id <> s.id
        and tstzrange(o.starts_at, o.ends_at) && tstzrange(s.starts_at, s.ends_at)
    ),
    exists (
      select 1 from public.availabilities a
      where a.chatter_id = p.id
        and a.weekday = wd
        and a.start_time <= local_start::time
        and (
          (not crosses and a.end_time >= local_end::time)
          or (crosses and a.end_time = '24:00'::time)
        )
    ),
    round((perf.rev_c / nullif(perf.hours_c, 0))::numeric, 2),
    round(coalesce(perf.hours_c, 0)::numeric, 1),
    round((perf.rev / nullif(perf.hours, 0))::numeric, 2),
    round(coalesce(perf.hours, 0)::numeric, 1)
  from public.profiles p
  left join perf on perf.chatter_id = p.id
  where p.role = 'chatter' and p.active
  order by 3 asc, 4 desc, 5 desc nulls last, 7 desc nulls last, 2;
end;
$$;

-- ---------------------------------------------------------------------
-- Copie d'une semaine vers la suivante (mêmes créneaux, mêmes chatters).
-- Les shifts qui entreraient en conflit sont copiés sans chatter.
-- p_week_start : lundi de la semaine SOURCE (date, heure de Paris).
-- ---------------------------------------------------------------------

create or replace function public.copy_week(p_week_start date)
returns int
language plpgsql security definer set search_path = public as $$
declare
  src_from timestamptz := (p_week_start::timestamp) at time zone public.app_tz();
  src_to   timestamptz := ((p_week_start + 7)::timestamp) at time zone public.app_tz();
  r        record;
  n        int := 0;
  new_start timestamptz;
  new_end   timestamptz;
begin
  if not public.is_admin() then raise exception 'Réservé à l''admin'; end if;

  for r in
    select * from public.shifts
    where starts_at >= src_from and starts_at < src_to
    order by starts_at
  loop
    -- +7 jours en heure locale (gère le changement d'heure).
    new_start := ((r.starts_at at time zone public.app_tz()) + interval '7 days') at time zone public.app_tz();
    new_end   := ((r.ends_at   at time zone public.app_tz()) + interval '7 days') at time zone public.app_tz();

    if exists (
      select 1 from public.shifts d
      where d.creator_id = r.creator_id and d.starts_at = new_start and d.ends_at = new_end
    ) then
      continue; -- déjà copié
    end if;

    begin
      insert into public.shifts (creator_id, chatter_id, starts_at, ends_at, notes)
      values (r.creator_id, r.chatter_id, new_start, new_end, r.notes);
    exception when exclusion_violation then
      insert into public.shifts (creator_id, chatter_id, starts_at, ends_at, notes)
      values (r.creator_id, null, new_start, new_end, r.notes);
    end;
    n := n + 1;
  end loop;

  return n;
end;
$$;

grant execute on function public.report_shift_revenue(uuid, numeric) to authenticated;
grant execute on function public.chatter_stats(int) to authenticated;
grant execute on function public.suggest_chatters(uuid) to authenticated;
grant execute on function public.copy_week(date) to authenticated;
