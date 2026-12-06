-- =============================================================================
-- UNIVEReSANTE VR — Migration 009 : Système RBAC étanche (lecteur / admin)
-- + RLS strict sur toutes les tables cliniques + Seed super-admin global
--
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- Compte super-administrateur créé automatiquement si absent :
--   Identifiant : admin (interne : admin@univeresante.fr)
--   Mot de passe : univeresante
--   Rôle : admin
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. TABLE public.profiles (liée à auth.users ON DELETE CASCADE)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  role text not null default 'lecteur'
    check (role in ('lecteur', 'admin')),
  institution text,
  specialty text,
  avatar_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Migration idempotente des anciens rôles ('enseignant', 'concepteur_vr', 'etudiant') -> 'lecteur'
alter table public.profiles
  drop constraint if exists profiles_role_check;

update public.profiles
  set role = 'lecteur'
  where role is null or role not in ('lecteur', 'admin');

alter table public.profiles
  alter column role set default 'lecteur';

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('lecteur', 'admin'));

-- -----------------------------------------------------------------------------
-- 2. FONCTION HELPER is_admin() & TRIGGER D'INSCRIPTION (rôle 'lecteur' par défaut)
-- -----------------------------------------------------------------------------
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

-- Trigger automatique à chaque nouvelle inscription dans auth.users :
-- attribue STRICTEMENT 'lecteur' (sauf pour le super-admin global admin@univeresante.fr / admin%)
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

-- Synchronise les utilisateurs auth.users éventuellement déjà présents sans ligne profiles
insert into public.profiles (id, email, full_name, role)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1)),
  case
    when lower(u.email) = 'admin@univeresante.fr' then 'admin'
    else 'lecteur'
  end
from auth.users u
where not exists (
  select 1 from public.profiles p where p.id = u.id
);

-- -----------------------------------------------------------------------------
-- 3. SEED DU SUPER-ADMINISTRATEUR GLOBAL (admin@univeresante.fr / univeresante)
-- -----------------------------------------------------------------------------
do $$
declare
  v_admin_id uuid;
  v_encrypted_pw text;
begin
  select id into v_admin_id
  from auth.users
  where lower(email) = 'admin@univeresante.fr'
  limit 1;

  if v_admin_id is null then
    v_admin_id := gen_random_uuid();
    v_encrypted_pw := crypt('univeresante', gen_salt('bf'));

    insert into auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      confirmation_sent_at,
      confirmation_token,
      recovery_token,
      email_change,
      email_change_token_new,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at
    )
    values (
      '00000000-0000-0000-0000-000000000000',
      v_admin_id,
      'authenticated',
      'authenticated',
      'admin@univeresante.fr',
      v_encrypted_pw,
      now(),
      now(),
      '',
      '',
      '',
      '',
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Administrateur UNIVEReSANTE"}'::jsonb,
      now(),
      now()
    );

    insert into auth.identities (
      id,
      user_id,
      identity_data,
      provider,
      provider_id,
      last_sign_in_at,
      created_at,
      updated_at
    )
    values (
      gen_random_uuid(),
      v_admin_id,
      jsonb_build_object(
        'sub', v_admin_id::text,
        'email', 'admin@univeresante.fr',
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      v_admin_id::text,
      now(),
      now(),
      now()
    )
    on conflict do nothing;
  else
    -- Garantit que le compte admin est bien confirmé
    update auth.users
      set email_confirmed_at = coalesce(email_confirmed_at, now())
      where id = v_admin_id;
  end if;

  -- Garantit le rôle 'admin' dans public.profiles pour le super-admin et tout compte admin%
  insert into public.profiles (id, email, full_name, role, institution)
  values (
    v_admin_id,
    'admin@univeresante.fr',
    'Administrateur UNIVEReSANTE',
    'admin',
    'UVSQ · UFR Simone Veil – Santé'
  )
  on conflict (id) do update
    set role = 'admin',
        email = 'admin@univeresante.fr';

  update public.profiles
  set role = 'admin',
      updated_at = timezone('utc', now())
  where lower(email) = 'admin@univeresante.fr'
     or lower(email) like 'admin%';
end
$$;

-- -----------------------------------------------------------------------------
-- 4. POLITIQUES RLS ÉTANCHES :
--    - Lecture (SELECT) : tout utilisateur authentifié
--    - Écriture (INSERT / UPDATE / DELETE) : uniquement profiles.role = 'admin'
-- -----------------------------------------------------------------------------

-- 4.1 public.profiles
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

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
drop policy if exists "profiles_update_admin_all" on public.profiles;
drop policy if exists "profiles_update_self_no_role_escalation" on public.profiles;

-- Un admin peut modifier n'importe quel profil et basculer les rôles (lecteur <-> admin)
create policy "profiles_update_admin_all"
  on public.profiles for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Un utilisateur non-admin peut éditer ses informations de profil SAUF son rôle
create policy "profiles_update_self_no_role_escalation"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

-- 4.2 public.ecos_sdd (Référentiel SDD & Production VR)
alter table public.ecos_sdd enable row level security;

drop policy if exists "ecos_sdd_select_authenticated" on public.ecos_sdd;
drop policy if exists "ecos_sdd_insert_contributors" on public.ecos_sdd;
drop policy if exists "ecos_sdd_update_contributors" on public.ecos_sdd;
drop policy if exists "ecos_sdd_delete_admin" on public.ecos_sdd;
drop policy if exists "ecos_sdd_insert_admin" on public.ecos_sdd;
drop policy if exists "ecos_sdd_update_admin" on public.ecos_sdd;

create policy "ecos_sdd_select_authenticated"
  on public.ecos_sdd for select
  to authenticated
  using (true);

create policy "ecos_sdd_insert_admin"
  on public.ecos_sdd for insert
  to authenticated
  with check (public.is_admin());

create policy "ecos_sdd_update_admin"
  on public.ecos_sdd for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "ecos_sdd_delete_admin"
  on public.ecos_sdd for delete
  to authenticated
  using (public.is_admin());

-- 4.3 public.ecos_cases (Base ECOS & Analyse)
alter table public.ecos_cases enable row level security;

drop policy if exists "ecos_cases_select_authenticated" on public.ecos_cases;
drop policy if exists "ecos_cases_insert_contributors" on public.ecos_cases;
drop policy if exists "ecos_cases_update_owner_or_admin" on public.ecos_cases;
drop policy if exists "ecos_cases_delete_owner_or_admin" on public.ecos_cases;
drop policy if exists "ecos_cases_insert_admin" on public.ecos_cases;
drop policy if exists "ecos_cases_update_admin" on public.ecos_cases;
drop policy if exists "ecos_cases_delete_admin" on public.ecos_cases;

create policy "ecos_cases_select_authenticated"
  on public.ecos_cases for select
  to authenticated
  using (true);

create policy "ecos_cases_insert_admin"
  on public.ecos_cases for insert
  to authenticated
  with check (public.is_admin());

create policy "ecos_cases_update_admin"
  on public.ecos_cases for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "ecos_cases_delete_admin"
  on public.ecos_cases for delete
  to authenticated
  using (public.is_admin());

-- 4.4 public.clinical_media (Médiathèque Clinique)
alter table public.clinical_media enable row level security;

drop policy if exists "clinical_media_table_select" on public.clinical_media;
drop policy if exists "clinical_media_table_insert" on public.clinical_media;
drop policy if exists "clinical_media_table_update" on public.clinical_media;
drop policy if exists "clinical_media_table_delete" on public.clinical_media;

create policy "clinical_media_table_select"
  on public.clinical_media for select
  to authenticated
  using (true);

create policy "clinical_media_table_insert"
  on public.clinical_media for insert
  to authenticated
  with check (public.is_admin());

create policy "clinical_media_table_update"
  on public.clinical_media for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "clinical_media_table_delete"
  on public.clinical_media for delete
  to authenticated
  using (public.is_admin());

-- 4.5 public.prompts_library (Promptothèque IA)
alter table public.prompts_library enable row level security;

drop policy if exists "prompts_library_select" on public.prompts_library;
drop policy if exists "prompts_library_insert" on public.prompts_library;
drop policy if exists "prompts_library_update" on public.prompts_library;
drop policy if exists "prompts_library_delete" on public.prompts_library;

create policy "prompts_library_select"
  on public.prompts_library for select
  to authenticated
  using (true);

create policy "prompts_library_insert"
  on public.prompts_library for insert
  to authenticated
  with check (public.is_admin());

create policy "prompts_library_update"
  on public.prompts_library for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "prompts_library_delete"
  on public.prompts_library for delete
  to authenticated
  using (public.is_admin());

-- 4.6 Storage bucket 'clinical-media' : lecture libre/authentifiée, upload & suppression ADMIN uniquement
drop policy if exists "clinical_media_insert_authenticated" on storage.objects;
drop policy if exists "clinical_media_update_owner_or_admin" on storage.objects;
drop policy if exists "clinical_media_delete_owner_or_admin" on storage.objects;
drop policy if exists "clinical_media_insert_admin" on storage.objects;
drop policy if exists "clinical_media_update_admin" on storage.objects;
drop policy if exists "clinical_media_delete_admin" on storage.objects;

create policy "clinical_media_insert_admin"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'clinical-media'
    and public.is_admin()
  );

create policy "clinical_media_update_admin"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'clinical-media'
    and public.is_admin()
  );

create policy "clinical_media_delete_admin"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'clinical-media'
    and public.is_admin()
  );
