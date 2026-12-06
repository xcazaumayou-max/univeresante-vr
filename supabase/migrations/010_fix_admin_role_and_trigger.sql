-- =============================================================================
-- UNIVEReSANTE VR — Migration 010 : Correctif permissions Administrateur
--
-- Exécutez ce script dans le SQL Editor de votre projet Supabase :
-- 1. Synchronise les profils manquants depuis auth.users
-- 2. Force role = 'admin' pour le compte administrateur (admin@univeresante.fr / admin%)
-- 3. Met à jour le trigger handle_new_user() et is_admin()
-- 4. Vérifie les politiques RLS d'édition des rôles par l'administrateur
-- =============================================================================

-- 1. Crée les lignes manquantes dans public.profiles pour tout utilisateur auth.users existant
insert into public.profiles (id, email, full_name, role)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1)),
  case
    when lower(coalesce(u.email, '')) = 'admin@univeresante.fr'
      or lower(coalesce(u.email, '')) like 'admin%'
    then 'admin'
    else 'lecteur'
  end
from auth.users u
where not exists (
  select 1 from public.profiles p where p.id = u.id
)
on conflict (email) do nothing;

-- 2. Force le rôle 'admin' sur le compte administrateur dans public.profiles
update public.profiles
set role = 'admin',
    updated_at = timezone('utc', now())
where lower(email) = 'admin@univeresante.fr'
   or lower(email) like 'admin%';

-- 3. Fonction helper is_admin() : reconnaît profiles.role = 'admin' ET l'e-mail admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'admin@univeresante.fr'
    or lower(coalesce(auth.jwt() ->> 'email', '')) like 'admin@%'
    or exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role = 'admin'
    );
$$;

-- 4. Trigger d'inscription automatique : 'admin' pour l'administrateur, 'lecteur' pour tous les autres
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text;
begin
  if lower(coalesce(new.email, '')) = 'admin@univeresante.fr'
     or lower(coalesce(new.email, '')) like 'admin%' then
    assigned_role := 'admin';
  else
    assigned_role := 'lecteur';
  end if;

  insert into public.profiles (id, email, full_name, role, institution, specialty)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    assigned_role,
    new.raw_user_meta_data ->> 'institution',
    new.raw_user_meta_data ->> 'specialty'
  )
  on conflict (id) do update
    set email = excluded.email,
        role = case
          when excluded.role = 'admin' then 'admin'
          else public.profiles.role
        end,
        updated_at = timezone('utc', now());

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5. Garantit que l'administrateur peut modifier les rôles de tous les collègues depuis Paramètres
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "profiles_insert_self" on public.profiles;
drop policy if exists "profiles_insert_admin_only" on public.profiles;
create policy "profiles_insert_admin_only"
  on public.profiles for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "profiles_update_admin_all" on public.profiles;
create policy "profiles_update_admin_all"
  on public.profiles for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 6. Vérification immédiate : affiche tous les profils et leur rôle actif
select id, email, full_name, role, created_at
from public.profiles
order by role asc, created_at desc;
