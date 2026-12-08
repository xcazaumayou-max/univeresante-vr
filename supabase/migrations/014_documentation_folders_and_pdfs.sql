-- =============================================================================
-- UNIVEReSANTE VR — Migration 014 : Module Documentation (Arborescence & PDF privés)
--
-- Crée :
--   1. Table `public.doc_folders` (arborescence illimitée avec ON DELETE CASCADE)
--   2. Table `public.doc_files` (métadonnées PDF liées aux dossiers)
--   3. Bucket Supabase Storage privé `documentation-pdfs` (PDF uniquement, max 15 Mo)
--   4. Politiques RLS strictes :
--        - SELECT : tous les utilisateurs authentifiés
--        - INSERT / UPDATE / DELETE : uniquement administrateurs (admin / super_admin)
--
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

-- 1. Helper SQL dédié : vérifie que l'utilisateur connecté est admin / super_admin
create or replace function public.is_documentation_admin()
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
        and role in ('admin', 'super_admin')
    );
$$;

-- 2. Table `public.doc_folders` (arborescence illimitée dossiers / sous-dossiers)
create table if not exists public.doc_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  parent_id uuid references public.doc_folders(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_doc_folders_parent_id on public.doc_folders (parent_id);
create index if not exists idx_doc_folders_name on public.doc_folders (name);

-- 3. Table `public.doc_files` (documents PDF stockés dans le bucket privé)
create table if not exists public.doc_files (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  folder_id uuid references public.doc_folders(id) on delete cascade,
  storage_path text not null unique,
  file_size bigint not null default 0 check (file_size >= 0 and file_size <= 15728640),
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_doc_files_folder_id on public.doc_files (folder_id);
create index if not exists idx_doc_files_name on public.doc_files (name);

-- 4. Bucket Supabase Storage PRIVÉ `documentation-pdfs` (.pdf uniquement, max 15 Mo)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documentation-pdfs',
  'documentation-pdfs',
  false,
  15728640, -- 15 Mo (15 * 1024 * 1024 octets)
  array['application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 15728640,
      allowed_mime_types = array['application/pdf'];

-- 5. Politiques RLS strictes sur `public.doc_folders`
alter table public.doc_folders enable row level security;

drop policy if exists "doc_folders_select_authenticated" on public.doc_folders;
drop policy if exists "doc_folders_insert_admin" on public.doc_folders;
drop policy if exists "doc_folders_update_admin" on public.doc_folders;
drop policy if exists "doc_folders_delete_admin" on public.doc_folders;

create policy "doc_folders_select_authenticated"
  on public.doc_folders for select
  to authenticated
  using (true);

create policy "doc_folders_insert_admin"
  on public.doc_folders for insert
  to authenticated
  with check (public.is_documentation_admin());

create policy "doc_folders_update_admin"
  on public.doc_folders for update
  to authenticated
  using (public.is_documentation_admin())
  with check (public.is_documentation_admin());

create policy "doc_folders_delete_admin"
  on public.doc_folders for delete
  to authenticated
  using (public.is_documentation_admin());

-- 6. Politiques RLS strictes sur `public.doc_files`
alter table public.doc_files enable row level security;

drop policy if exists "doc_files_select_authenticated" on public.doc_files;
drop policy if exists "doc_files_insert_admin" on public.doc_files;
drop policy if exists "doc_files_update_admin" on public.doc_files;
drop policy if exists "doc_files_delete_admin" on public.doc_files;

create policy "doc_files_select_authenticated"
  on public.doc_files for select
  to authenticated
  using (true);

create policy "doc_files_insert_admin"
  on public.doc_files for insert
  to authenticated
  with check (public.is_documentation_admin());

create policy "doc_files_update_admin"
  on public.doc_files for update
  to authenticated
  using (public.is_documentation_admin())
  with check (public.is_documentation_admin());

create policy "doc_files_delete_admin"
  on public.doc_files for delete
  to authenticated
  using (public.is_documentation_admin());

-- 7. Politiques RLS strictes sur Storage bucket `documentation-pdfs`
drop policy if exists "doc_pdfs_select_authenticated" on storage.objects;
drop policy if exists "doc_pdfs_insert_admin" on storage.objects;
drop policy if exists "doc_pdfs_update_admin" on storage.objects;
drop policy if exists "doc_pdfs_delete_admin" on storage.objects;

-- Lecture / création d'URL signées autorisée à tous les utilisateurs authentifiés
create policy "doc_pdfs_select_authenticated"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'documentation-pdfs');

-- Upload, modification et suppression réservés strictement aux administrateurs
create policy "doc_pdfs_insert_admin"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'documentation-pdfs'
    and public.is_documentation_admin()
  );

create policy "doc_pdfs_update_admin"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'documentation-pdfs'
    and public.is_documentation_admin()
  )
  with check (
    bucket_id = 'documentation-pdfs'
    and public.is_documentation_admin()
  );

create policy "doc_pdfs_delete_admin"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'documentation-pdfs'
    and public.is_documentation_admin()
  );

-- 8. Droits GRANT explicites pour le rôle PostgreSQL `authenticated` + rechargement du cache PostgREST
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.doc_folders to authenticated;
grant select, insert, update, delete on table public.doc_files to authenticated;
grant execute on function public.is_documentation_admin() to authenticated;

-- Force PostgREST à recharger immédiatement le cache de schéma (évite l'erreur PGRST205)
notify pgrst, 'reload schema';

-- 9. Vérification immédiate des tables et politiques créées
select tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public'
  and tablename in ('doc_folders', 'doc_files')
order by tablename, policyname;
