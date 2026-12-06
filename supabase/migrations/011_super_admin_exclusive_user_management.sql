-- =============================================================================
-- UNIVEReSANTE VR — Migration 011 : Rôles à 3 niveaux & verrouillage Super-Admin
--
-- Rôles applicatifs :
--   - 'lecteur'     : consultation seule sur toute l'application
--   - 'editeur'     : droits complets d'édition (Référentiel, Base ECOS, Médiathèque, Promptothèque)
--                     MAIS aucun accès à la gestion des utilisateurs / droits
--   - 'super_admin' : réservé EXCLUSIVEMENT à admin@univeresante.fr
--                     (édition complète + gestion exclusive des utilisateurs)
--
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

-- 1. Mise à jour de la contrainte role sur public.profiles
alter table public.profiles
  drop constraint if exists profiles_role_check;

-- Force 'super_admin' EXCLUSIVEMENT pour admin@univeresante.fr
update public.profiles
set role = 'super_admin',
    updated_at = timezone('utc', now())
where lower(email) = 'admin@univeresante.fr';

-- Convertit tout autre ancien compte 'admin' ou 'super_admin' en 'editeur'
update public.profiles
set role = 'editeur',
    updated_at = timezone('utc', now())
where lower(email) <> 'admin@univeresante.fr'
  and role in ('admin', 'super_admin');

-- Convertit tout rôle inconnu / nul en 'lecteur'
update public.profiles
set role = 'lecteur',
    updated_at = timezone('utc', now())
where role is null
   or role not in ('lecteur', 'editeur', 'super_admin');

alter table public.profiles
  alter column role set default 'lecteur';

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('lecteur', 'editeur', 'super_admin'));

-- 2. Helpers de sécurité SQL :
--    - is_super_admin() : EXCLUSIVEMENT admin@univeresante.fr
--    - can_edit_content() / is_admin() : 'super_admin' OU 'editeur'
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'admin@univeresante.fr';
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
        and role in ('editeur', 'super_admin')
    );
$$;

-- Conserve is_admin() comme alias de can_edit_content() pour les tables cliniques
-- (ecos_sdd, ecos_cases, clinical_media, prompts_library, storage.objects)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_edit_content();
$$;

-- 3. Trigger automatique à l'inscription :
--    - admin@univeresante.fr -> 'super_admin'
--    - tout autre compte     -> 'lecteur'
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text;
begin
  if lower(coalesce(new.email, '')) = 'admin@univeresante.fr' then
    assigned_role := 'super_admin';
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
          when lower(coalesce(excluded.email, '')) = 'admin@univeresante.fr' then 'super_admin'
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

-- 4. RLS étanche sur public.profiles :
--    SEUL le super_admin (admin@univeresante.fr) peut modifier le rôle d'un autre utilisateur.
--    Les 'editeur' ne peuvent JAMAIS modifier les droits d'accès d'un compte.
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "profiles_insert_self" on public.profiles;
drop policy if exists "profiles_insert_admin_only" on public.profiles;
drop policy if exists "profiles_insert_super_admin_only" on public.profiles;
create policy "profiles_insert_super_admin_only"
  on public.profiles for insert
  to authenticated
  with check (public.is_super_admin());

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
drop policy if exists "profiles_update_admin_all" on public.profiles;
drop policy if exists "profiles_update_super_admin_all" on public.profiles;
drop policy if exists "profiles_update_self_no_role_escalation" on public.profiles;

-- Seul admin@univeresante.fr peut modifier les rôles (et seul admin@univeresante.fr peut être super_admin)
create policy "profiles_update_super_admin_all"
  on public.profiles for update
  to authenticated
  using (public.is_super_admin())
  with check (
    public.is_super_admin()
    and (
      role in ('lecteur', 'editeur')
      or (role = 'super_admin' and lower(email) = 'admin@univeresante.fr')
    )
  );

-- Tout utilisateur (lecteur ou éditeur) peut modifier son propre nom/institution/spécialité SANS changer son rôle
create policy "profiles_update_self_no_role_escalation"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

-- 5. Vérification immédiate des comptes et rôles
select id, email, full_name, role, created_at
from public.profiles
order by
  case role
    when 'super_admin' then 0
    when 'editeur' then 1
    else 2
  end,
  created_at desc;
