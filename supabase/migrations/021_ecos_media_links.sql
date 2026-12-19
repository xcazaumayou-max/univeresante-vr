-- =============================================================================
-- UNIVEReSANTE VR — Migration 021 : Table de liaison ECOS ↔ Médiathèque Clinique
--
-- Crée la table `public.ecos_media_links` permettant de lier une ou plusieurs
-- images de `public.clinical_media` à une fiche ECOS (`public.ecos_cases`)
-- avec une légende dédiée et un ordre d'affichage.
--
-- Sécurité RLS :
--   - SELECT : tous les utilisateurs authentifiés (lecteurs, éditeurs, admins)
--   - INSERT / UPDATE / DELETE : éditeurs, administrateurs et super-administrateur
--
-- Script ré-exécutable sans erreur.
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

create table if not exists public.ecos_media_links (
  id uuid primary key default gen_random_uuid(),
  ecos_case_id uuid not null references public.ecos_cases(id) on delete cascade,
  media_id uuid not null references public.clinical_media(id) on delete cascade,
  caption text,
  display_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default timezone('utc', now()),
  constraint ecos_media_links_case_media_unique unique (ecos_case_id, media_id)
);

create index if not exists idx_ecos_media_links_ecos_case_id
  on public.ecos_media_links(ecos_case_id, display_order, created_at);

create index if not exists idx_ecos_media_links_media_id
  on public.ecos_media_links(media_id);

-- Helper SQL idempotent pour vérifier les droits d'édition (éditeur / admin / super_admin)
create or replace function public.can_edit_ecos_media()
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
        and lower(coalesce(role, '')) in ('editeur', 'editor', 'admin', 'super_admin')
    );
$$;

alter table public.ecos_media_links enable row level security;

drop policy if exists "ecos_media_links_select_authenticated" on public.ecos_media_links;
create policy "ecos_media_links_select_authenticated"
  on public.ecos_media_links for select
  to authenticated
  using (true);

drop policy if exists "ecos_media_links_insert_editors" on public.ecos_media_links;
create policy "ecos_media_links_insert_editors"
  on public.ecos_media_links for insert
  to authenticated
  with check (public.can_edit_ecos_media());

drop policy if exists "ecos_media_links_update_editors" on public.ecos_media_links;
create policy "ecos_media_links_update_editors"
  on public.ecos_media_links for update
  to authenticated
  using (public.can_edit_ecos_media())
  with check (public.can_edit_ecos_media());

drop policy if exists "ecos_media_links_delete_editors" on public.ecos_media_links;
create policy "ecos_media_links_delete_editors"
  on public.ecos_media_links for delete
  to authenticated
  using (public.can_edit_ecos_media());

-- Backfill idempotent des liens déjà présents via `clinical_media.ecos_case_id`
insert into public.ecos_media_links (ecos_case_id, media_id, caption, display_order, created_by)
select
  cm.ecos_case_id,
  cm.id,
  cm.clinical_notes,
  0,
  cm.created_by
from public.clinical_media cm
where cm.ecos_case_id is not null
on conflict (ecos_case_id, media_id) do nothing;

-- Activation Supabase Realtime sur `public.ecos_media_links`
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ecos_media_links'
  ) then
    alter publication supabase_realtime add table public.ecos_media_links;
  end if;
end
$$;
