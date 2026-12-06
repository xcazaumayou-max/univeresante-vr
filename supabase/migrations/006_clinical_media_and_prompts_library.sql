-- =============================================================================
-- UniverESante VR — Migration 006 : Médiathèque Clinique & Promptothèque IA
-- Crée les tables `public.clinical_media` et `public.prompts_library`,
-- configure le bucket public `clinical-media` dans Supabase Storage + RLS + Realtime.
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

-- 1. Bucket public Supabase Storage : 'clinical-media'
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'clinical-media',
  'clinical-media',
  true,
  52428800,
  array[
    'image/webp',
    'image/png',
    'image/jpeg',
    'image/gif',
    'application/pdf'
  ]
)
on conflict (id) do update
  set public = true,
      allowed_mime_types = array[
        'image/webp',
        'image/png',
        'image/jpeg',
        'image/gif',
        'application/pdf'
      ];

drop policy if exists "clinical_media_public_read" on storage.objects;
create policy "clinical_media_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'clinical-media');

drop policy if exists "clinical_media_insert_authenticated" on storage.objects;
create policy "clinical_media_insert_authenticated"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'clinical-media'
    and auth.uid() is not null
  );

drop policy if exists "clinical_media_delete_owner_or_admin" on storage.objects;
create policy "clinical_media_delete_owner_or_admin"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'clinical-media'
    and (owner = auth.uid() or public.is_admin())
  );

-- 2. Table : public.clinical_media (Métadonnées imagerie WebP)
create table if not exists public.clinical_media (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  modality text not null
    check (char_length(trim(modality)) > 0),
  specialty text not null,
  sdd_number integer,
  sdd_code text,
  sdd_title text,
  ecos_case_id uuid references public.ecos_cases(id) on delete set null,
  sdd_id uuid references public.ecos_sdd(id) on delete set null,
  public_url text not null,
  storage_path text not null unique,
  original_size_bytes bigint not null check (original_size_bytes >= 0),
  compressed_size_bytes bigint not null check (compressed_size_bytes >= 0),
  width integer,
  height integer,
  clinical_notes text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_by_name text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Migration idempotente : autorise les modalités d'examens personnalisées (texte non vide)
alter table public.clinical_media
  drop constraint if exists clinical_media_modality_check;

alter table public.clinical_media
  add constraint clinical_media_modality_check
  check (char_length(trim(modality)) > 0);

create index if not exists idx_clinical_media_modality on public.clinical_media(modality);
create index if not exists idx_clinical_media_specialty on public.clinical_media(specialty);
create index if not exists idx_clinical_media_sdd_number on public.clinical_media(sdd_number);

drop trigger if exists trg_clinical_media_updated_at on public.clinical_media;
create trigger trg_clinical_media_updated_at
  before update on public.clinical_media
  for each row execute function public.handle_updated_at();

alter table public.clinical_media enable row level security;

drop policy if exists "clinical_media_table_select" on public.clinical_media;
create policy "clinical_media_table_select"
  on public.clinical_media for select
  to authenticated
  using (true);

drop policy if exists "clinical_media_table_insert" on public.clinical_media;
create policy "clinical_media_table_insert"
  on public.clinical_media for insert
  to authenticated
  with check (auth.uid() is not null);

drop policy if exists "clinical_media_table_update" on public.clinical_media;
create policy "clinical_media_table_update"
  on public.clinical_media for update
  to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

drop policy if exists "clinical_media_table_delete" on public.clinical_media;
create policy "clinical_media_table_delete"
  on public.clinical_media for delete
  to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- 3. Table : public.prompts_library (Promptothèque IA ECOS & VR)
create table if not exists public.prompts_library (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  category text not null
    check (char_length(trim(category)) > 0),
  prompt_content text not null,
  competence_tags text[] not null default '{}',
  variables text[] not null default '{}',
  recommended_model text not null default 'gemini-3.5-flash-lite',
  is_public boolean not null default true,
  is_official boolean not null default false,
  usage_count integer not null default 0 check (usage_count >= 0),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_by_name text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Migration idempotente : autorise les catégories personnalisées dynamiques (texte non vide)
alter table public.prompts_library
  drop constraint if exists prompts_library_category_check;

update public.prompts_library
  set category = 'Simulation Patient / Script d''acteur'
  where category = 'Patient standardisé / Script d''acteur';

alter table public.prompts_library
  add constraint prompts_library_category_check
  check (char_length(trim(category)) > 0);

create index if not exists idx_prompts_library_category on public.prompts_library(category);
create index if not exists idx_prompts_library_tags on public.prompts_library using gin(competence_tags);

drop trigger if exists trg_prompts_library_updated_at on public.prompts_library;
create trigger trg_prompts_library_updated_at
  before update on public.prompts_library
  for each row execute function public.handle_updated_at();

alter table public.prompts_library enable row level security;

drop policy if exists "prompts_library_select" on public.prompts_library;
create policy "prompts_library_select"
  on public.prompts_library for select
  to authenticated
  using (is_public = true or created_by = auth.uid() or public.is_admin());

drop policy if exists "prompts_library_insert" on public.prompts_library;
create policy "prompts_library_insert"
  on public.prompts_library for insert
  to authenticated
  with check (auth.uid() is not null);

drop policy if exists "prompts_library_update" on public.prompts_library;
create policy "prompts_library_update"
  on public.prompts_library for update
  to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

drop policy if exists "prompts_library_delete" on public.prompts_library;
create policy "prompts_library_delete"
  on public.prompts_library for delete
  to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- 4. Activation Supabase Realtime sur clinical_media et prompts_library
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'clinical_media'
  ) then
    alter publication supabase_realtime add table public.clinical_media;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'prompts_library'
  ) then
    alter publication supabase_realtime add table public.prompts_library;
  end if;
end
$$;
