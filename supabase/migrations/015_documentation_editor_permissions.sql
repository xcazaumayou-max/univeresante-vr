-- =============================================================================
-- UNIVEReSANTE VR — Migration 015 : Droits Éditeur sur le module Documentation
--
-- Étend les droits d'écriture (INSERT, UPDATE, DELETE) aux rôles :
--   - 'editeur' / 'editor'
--   - 'admin' / 'super_admin' (et admin@univeresante.fr)
-- sur :
--   - public.doc_folders
--   - public.doc_files
--   - storage.objects (bucket privé 'documentation-pdfs')
--
-- Conserve la lecture (SELECT) ouverte à tous les utilisateurs authentifiés
-- (dont le rôle 'lecteur' en consultation seule).
--
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

-- 1. Fonction helper SQL : autorise éditeurs, administrateurs et super-administrateur
create or replace function public.can_manage_documentation()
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

-- Synchronise l'ancien helper si référencé ailleurs
create or replace function public.is_documentation_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_manage_documentation();
$$;

-- 2. Politiques RLS sur `public.doc_folders`
alter table public.doc_folders enable row level security;

drop policy if exists "doc_folders_select_authenticated" on public.doc_folders;
drop policy if exists "doc_folders_insert_admin" on public.doc_folders;
drop policy if exists "doc_folders_update_admin" on public.doc_folders;
drop policy if exists "doc_folders_delete_admin" on public.doc_folders;
drop policy if exists "doc_folders_insert_editors" on public.doc_folders;
drop policy if exists "doc_folders_update_editors" on public.doc_folders;
drop policy if exists "doc_folders_delete_editors" on public.doc_folders;

create policy "doc_folders_select_authenticated"
  on public.doc_folders for select
  to authenticated
  using (true);

create policy "doc_folders_insert_editors"
  on public.doc_folders for insert
  to authenticated
  with check (public.can_manage_documentation());

create policy "doc_folders_update_editors"
  on public.doc_folders for update
  to authenticated
  using (public.can_manage_documentation())
  with check (public.can_manage_documentation());

create policy "doc_folders_delete_editors"
  on public.doc_folders for delete
  to authenticated
  using (public.can_manage_documentation());

-- 3. Politiques RLS sur `public.doc_files`
alter table public.doc_files enable row level security;

drop policy if exists "doc_files_select_authenticated" on public.doc_files;
drop policy if exists "doc_files_insert_admin" on public.doc_files;
drop policy if exists "doc_files_update_admin" on public.doc_files;
drop policy if exists "doc_files_delete_admin" on public.doc_files;
drop policy if exists "doc_files_insert_editors" on public.doc_files;
drop policy if exists "doc_files_update_editors" on public.doc_files;
drop policy if exists "doc_files_delete_editors" on public.doc_files;

create policy "doc_files_select_authenticated"
  on public.doc_files for select
  to authenticated
  using (true);

create policy "doc_files_insert_editors"
  on public.doc_files for insert
  to authenticated
  with check (public.can_manage_documentation());

create policy "doc_files_update_editors"
  on public.doc_files for update
  to authenticated
  using (public.can_manage_documentation())
  with check (public.can_manage_documentation());

create policy "doc_files_delete_editors"
  on public.doc_files for delete
  to authenticated
  using (public.can_manage_documentation());

-- 4. Politiques RLS sur `storage.objects` (bucket privé `documentation-pdfs`)
drop policy if exists "doc_pdfs_select_authenticated" on storage.objects;
drop policy if exists "doc_pdfs_insert_admin" on storage.objects;
drop policy if exists "doc_pdfs_update_admin" on storage.objects;
drop policy if exists "doc_pdfs_delete_admin" on storage.objects;
drop policy if exists "doc_pdfs_insert_editors" on storage.objects;
drop policy if exists "doc_pdfs_update_editors" on storage.objects;
drop policy if exists "doc_pdfs_delete_editors" on storage.objects;

create policy "doc_pdfs_select_authenticated"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'documentation-pdfs');

create policy "doc_pdfs_insert_editors"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'documentation-pdfs'
    and public.can_manage_documentation()
  );

create policy "doc_pdfs_update_editors"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'documentation-pdfs'
    and public.can_manage_documentation()
  )
  with check (
    bucket_id = 'documentation-pdfs'
    and public.can_manage_documentation()
  );

create policy "doc_pdfs_delete_editors"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'documentation-pdfs'
    and public.can_manage_documentation()
  );

-- 5. Droits GRANT explicites + rechargement du cache PostgREST
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.doc_folders to authenticated;
grant select, insert, update, delete on table public.doc_files to authenticated;
grant execute on function public.can_manage_documentation() to authenticated;
grant execute on function public.is_documentation_admin() to authenticated;

notify pgrst, 'reload schema';

-- 6. Vérification immédiate des politiques actives
select tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public'
  and tablename in ('doc_folders', 'doc_files')
order by tablename, policyname;
