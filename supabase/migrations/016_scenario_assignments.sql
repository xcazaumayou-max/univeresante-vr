-- =============================================================================
-- UNIVEReSANTE VR — Migration 016 : Attributions de scénarios (Inscrits & Externes)
--
-- Permet au Super-Administrateur d'attribuer des scénarios VR (`public.ecos_sdd`)
-- et des stations ECOS (`public.ecos_cases`) à :
--   - Un ou plusieurs utilisateurs inscrits (`user_id` -> `public.profiles.id`)
--   - Une ou plusieurs personnes externes en texte libre (`external_name`)
--
-- Sécurité RLS :
--   - SELECT : tous les utilisateurs authentifiés
--   - INSERT / UPDATE / DELETE : strictement réservé au rôle `super_admin`
--
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

-- 1. Helper SQL strictement réservé au Super-Administrateur
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'admin@univeresante.fr'
    or exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and lower(coalesce(role, '')) = 'super_admin'
    );
$$;

-- 2. Table `public.scenario_assignments`
create table if not exists public.scenario_assignments (
  id uuid primary key default gen_random_uuid(),
  scenario_id uuid not null,
  scenario_type text not null default 'vr_sdd'
    check (scenario_type in ('vr_sdd', 'ecos_case')),
  user_id uuid references public.profiles(id) on delete cascade,
  external_name text,
  assigned_by uuid references public.profiles(id) on delete set null default auth.uid(),
  assigned_at timestamptz not null default timezone('utc', now()),

  -- Garantit qu'au moins un utilisateur inscrit OU un nom externe non vide est renseigné
  constraint scenario_assignments_target_check check (
    user_id is not null
    or (external_name is not null and char_length(trim(external_name)) > 0)
  )
);

comment on table public.scenario_assignments is
  'Attributions de scénarios VR (ecos_sdd) et stations ECOS (ecos_cases) à des comptes inscrits ou intervenants externes';

-- Index de recherche rapide (filtre "Mes scénarios attribués" & chargement par scénario)
create index if not exists idx_scenario_assignments_scenario
  on public.scenario_assignments (scenario_type, scenario_id);

create index if not exists idx_scenario_assignments_user_id
  on public.scenario_assignments (user_id)
  where user_id is not null;

-- Anti-doublons : un même utilisateur ou un même nom externe ne peut pas être attribué deux fois au même scénario
create unique index if not exists idx_scenario_assignments_unique_user
  on public.scenario_assignments (scenario_type, scenario_id, user_id)
  where user_id is not null;

create unique index if not exists idx_scenario_assignments_unique_external
  on public.scenario_assignments (scenario_type, scenario_id, lower(trim(external_name)))
  where user_id is null and external_name is not null;

-- 3. Nettoyage automatique en cascade lorsqu'un scénario VR ou une fiche ECOS est supprimé
create or replace function public.cleanup_scenario_assignments_on_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.scenario_assignments
  where scenario_id = old.id
    and scenario_type = tg_argv[0];
  return old;
end;
$$;

drop trigger if exists trg_cleanup_assignments_ecos_sdd on public.ecos_sdd;
create trigger trg_cleanup_assignments_ecos_sdd
  after delete on public.ecos_sdd
  for each row execute function public.cleanup_scenario_assignments_on_delete('vr_sdd');

drop trigger if exists trg_cleanup_assignments_ecos_cases on public.ecos_cases;
create trigger trg_cleanup_assignments_ecos_cases
  after delete on public.ecos_cases
  for each row execute function public.cleanup_scenario_assignments_on_delete('ecos_case');

-- 4. Politiques RLS strictes sur `public.scenario_assignments`
alter table public.scenario_assignments enable row level security;

drop policy if exists "scenario_assignments_select_authenticated" on public.scenario_assignments;
drop policy if exists "scenario_assignments_insert_super_admin" on public.scenario_assignments;
drop policy if exists "scenario_assignments_update_super_admin" on public.scenario_assignments;
drop policy if exists "scenario_assignments_delete_super_admin" on public.scenario_assignments;

-- Lecture autorisée à tous les utilisateurs authentifiés
create policy "scenario_assignments_select_authenticated"
  on public.scenario_assignments for select
  to authenticated
  using (true);

-- Écriture strictement réservée au Super-Administrateur
create policy "scenario_assignments_insert_super_admin"
  on public.scenario_assignments for insert
  to authenticated
  with check (public.is_super_admin());

create policy "scenario_assignments_update_super_admin"
  on public.scenario_assignments for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

create policy "scenario_assignments_delete_super_admin"
  on public.scenario_assignments for delete
  to authenticated
  using (public.is_super_admin());

-- 5. Droits GRANT explicites + rechargement du cache PostgREST
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.scenario_assignments to authenticated;
grant execute on function public.is_super_admin() to authenticated;

notify pgrst, 'reload schema';

-- 6. Vérification immédiate
select tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public'
  and tablename = 'scenario_assignments'
order by policyname;
