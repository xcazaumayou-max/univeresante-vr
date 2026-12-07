-- =============================================================================
-- UNIVEReSANTE VR — Migration 014 : Inscription libre avec validation Super-Admin
--
-- 1. Ajoute la colonne `status` ('en_attente' | 'actif' | 'refuse') à public.profiles
-- 2. Passe les comptes déjà existants (et le Super-Admin) à 'actif'
-- 3. Met à jour le trigger handle_new_user() :
--      - admin@univeresante.fr        -> role = 'super_admin', status = 'actif'
--      - invitation par Super-Admin   -> role = 'editeur'|'lecteur', status = 'actif'
--      - inscription publique libre   -> role = 'lecteur', status = 'en_attente'
-- 4. Renforce les politiques RLS : aucun compte 'en_attente' ou 'refuse' ne peut
--    lire les données cliniques ni auto-valider son propre statut.
--
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

-- 1. Colonne status sur public.profiles
do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'status'
  ) then
    alter table public.profiles
      add column status text not null default 'en_attente';

    -- Les comptes déjà présents avant cette migration restent actifs
    update public.profiles
    set status = 'actif',
        updated_at = timezone('utc', now());
  end if;
end
$$;

-- Garantit toujours status = 'actif' et role = 'super_admin' pour le Super-Admin
update public.profiles
set role = 'super_admin',
    status = 'actif',
    updated_at = timezone('utc', now())
where lower(email) = 'admin@univeresante.fr';

-- Normalise tout statut nul ou invalide
update public.profiles
set status = 'en_attente'
where status is null
   or status not in ('en_attente', 'actif', 'refuse');

alter table public.profiles
  drop constraint if exists profiles_status_check;

alter table public.profiles
  add constraint profiles_status_check
  check (status in ('en_attente', 'actif', 'refuse'));

alter table public.profiles
  alter column status set default 'en_attente';

create index if not exists idx_profiles_status on public.profiles (status);

-- 2. Helpers SQL mis à jour (tiennent compte de status = 'actif')
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'admin@univeresante.fr';
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_super_admin()
    or exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and status = 'actif'
    );
$$;

create or replace function public.can_edit_content()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_super_admin()
    or exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and status = 'actif'
        and role in ('editeur', 'super_admin')
    );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_edit_content();
$$;

-- 3. Trigger automatique d'inscription :
--    - admin@univeresante.fr            -> role = 'super_admin', status = 'actif'
--    - invitation par Super-Admin       -> role = metadata.role, status = 'actif'
--    - inscription publique standard    -> role = 'lecteur',     status = 'en_attente'
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  invited_by text;
  is_super_admin_invite boolean;
  assigned_role text;
  assigned_status text;
begin
  requested_role := lower(trim(coalesce(new.raw_user_meta_data ->> 'role', '')));
  invited_by := lower(trim(coalesce(new.raw_user_meta_data ->> 'invited_by', '')));
  is_super_admin_invite := (invited_by = 'admin@univeresante.fr' or new.invited_at is not null);

  if lower(coalesce(new.email, '')) = 'admin@univeresante.fr' then
    assigned_role := 'super_admin';
    assigned_status := 'actif';
  elsif is_super_admin_invite and requested_role in ('editeur', 'lecteur') then
    assigned_role := requested_role;
    assigned_status := 'actif';
  else
    assigned_role := 'lecteur';
    assigned_status := 'en_attente';
  end if;

  insert into public.profiles (id, email, full_name, role, status, institution, specialty)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    assigned_role,
    assigned_status,
    new.raw_user_meta_data ->> 'institution',
    new.raw_user_meta_data ->> 'specialty'
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        role = case
          when lower(coalesce(excluded.email, '')) = 'admin@univeresante.fr' then 'super_admin'
          when is_super_admin_invite and requested_role in ('editeur', 'lecteur') then requested_role
          else public.profiles.role
        end,
        status = case
          when lower(coalesce(excluded.email, '')) = 'admin@univeresante.fr' then 'actif'
          when is_super_admin_invite then 'actif'
          else public.profiles.status
        end,
        updated_at = timezone('utc', now());

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4. RLS étanche sur public.profiles :
--    - Un utilisateur en attente peut lire SON propre profil (pour savoir qu'il est 'en_attente')
--    - Un utilisateur actif ou Super-Admin peut lire les profils
--    - SEUL le Super-Admin peut valider/refuser (modifier status ou role) ou supprimer un profil
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id or public.is_active_user());

drop policy if exists "profiles_update_super_admin_all" on public.profiles;
create policy "profiles_update_super_admin_all"
  on public.profiles for update
  to authenticated
  using (public.is_super_admin())
  with check (
    public.is_super_admin()
    and status in ('en_attente', 'actif', 'refuse')
    and (
      role in ('lecteur', 'editeur')
      or (role = 'super_admin' and lower(email) = 'admin@univeresante.fr')
    )
  );

drop policy if exists "profiles_update_self_no_role_escalation" on public.profiles;
create policy "profiles_update_self_no_role_escalation"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and status = (select p.status from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "profiles_delete_super_admin" on public.profiles;
create policy "profiles_delete_super_admin"
  on public.profiles for delete
  to authenticated
  using (
    public.is_super_admin()
    and lower(email) <> 'admin@univeresante.fr'
  );

-- 5. Verrouillage lecture des tables cliniques : réservé aux comptes actifs (status = 'actif')
drop policy if exists "ecos_sdd_select_authenticated" on public.ecos_sdd;
create policy "ecos_sdd_select_authenticated"
  on public.ecos_sdd for select
  to authenticated
  using (public.is_active_user());

drop policy if exists "ecos_cases_select_authenticated" on public.ecos_cases;
create policy "ecos_cases_select_authenticated"
  on public.ecos_cases for select
  to authenticated
  using (public.is_active_user());

drop policy if exists "clinical_media_table_select" on public.clinical_media;
create policy "clinical_media_table_select"
  on public.clinical_media for select
  to authenticated
  using (public.is_active_user());

drop policy if exists "prompts_library_select" on public.prompts_library;
create policy "prompts_library_select"
  on public.prompts_library for select
  to authenticated
  using (public.is_active_user());

-- 6. Vérification immédiate
select id, email, full_name, role, status, created_at
from public.profiles
order by
  case status
    when 'en_attente' then 0
    when 'actif' then 1
    else 2
  end,
  created_at desc;
