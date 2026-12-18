-- =============================================================================
-- UniverESante VR — Script SQL complet pour Supabase (PostgreSQL + Storage + RLS)
-- Exécutez ce script dans le SQL Editor de votre projet Supabase (plan gratuit).
-- =============================================================================

-- Extensions requises
create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. FONCTIONS UTILITAIRES (updated_at & vérification admin sans récursion RLS)
-- =============================================================================

create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- =============================================================================
-- 2. TABLE : profiles (Profils utilisateurs liés à auth.users)
-- =============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text,
  role text not null default 'enseignant'
    check (role in ('admin', 'enseignant', 'concepteur_vr', 'etudiant')),
  institution text,
  specialty text,
  avatar_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.profiles is 'Profils utilisateurs de la plateforme UniverESante VR';

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

-- Fonction helper SECURITY DEFINER pour tester le rôle admin sans récursion RLS
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

-- Trigger d'auto-création du profil à l'inscription dans Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role, institution, specialty)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    case
      when (new.raw_user_meta_data ->> 'role') in ('enseignant', 'concepteur_vr', 'etudiant')
        then new.raw_user_meta_data ->> 'role'
      else 'enseignant'
    end,
    new.raw_user_meta_data ->> 'institution',
    new.raw_user_meta_data ->> 'specialty'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- 3. TABLE : ecos_sdd (Référentiel SDD ECOS & suivi de production VR)
-- =============================================================================

create table if not exists public.ecos_sdd (
  id uuid primary key default gen_random_uuid(),
  sdd_number integer not null check (sdd_number > 0),
  code text not null, -- ex: "SDD-001"
  title text not null,
  famille text
    check (famille is null or famille in (
      'Symptômes et signes cliniques',
      'Données paracliniques',
      'Prise en charge aiguë et chronique',
      'Prévention',
      'Situations diverses et relationnelles'
    )),
  competence text not null default 'Stratégie diagnostique'
    check (competence in (
      'Entretien/Interrogatoire',
      'Examen clinique',
      'Urgence vitale',
      'Synthèse de résultats d’examen paracliniques',
      'Stratégie pertinente de la prise en charge',
      'Stratégie diagnostique',
      'Procédure',
      'Iconographie',
      'Education/prévention',
      'Annonce/ Information au patient',
      'Communication interprofessionnelle'
    )),
  competences text[] not null default array['Stratégie diagnostique']::text[]
    check (competences <@ array[
      'Entretien/Interrogatoire',
      'Examen clinique',
      'Urgence vitale',
      'Synthèse de résultats d’examen paracliniques',
      'Stratégie pertinente de la prise en charge',
      'Stratégie diagnostique',
      'Procédure',
      'Iconographie',
      'Education/prévention',
      'Annonce/ Information au patient',
      'Communication interprofessionnelle'
    ]::text[]),
  specialties text[] not null default '{}',
  vr_status text not null default 'non_selectionne'
    check (vr_status in ('non_selectionne', 'en_cours_de_creation', 'recette_clinique', 'publie')),
  vr_priority text not null default 'moyenne'
    check (vr_priority in ('basse', 'moyenne', 'haute', 'critique')),
  vr_environment text, -- ex: "Box des urgences", "Cabinet médical", "Chambre CHU"
  vr_scenario_summary text,
  vr_build_url text,
  target_release_date date,
  assigned_to uuid references public.profiles(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_by_name text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.ecos_sdd is 'Référentiel des Situations de Départ (SDD) ECOS et suivi de production des scénarios VR';

create index if not exists idx_ecos_sdd_sdd_number on public.ecos_sdd(sdd_number);
create index if not exists idx_ecos_sdd_vr_status on public.ecos_sdd(vr_status);
create index if not exists idx_ecos_sdd_famille on public.ecos_sdd(famille);
create index if not exists idx_ecos_sdd_competence on public.ecos_sdd(competence);
create index if not exists idx_ecos_sdd_competences on public.ecos_sdd using gin(competences);
create index if not exists idx_ecos_sdd_title_lower on public.ecos_sdd(lower(title));
create index if not exists idx_ecos_sdd_specialties on public.ecos_sdd using gin(specialties);

create trigger trg_ecos_sdd_updated_at
  before update on public.ecos_sdd
  for each row execute function public.handle_updated_at();

-- Auto-remplissage serveur du créateur (created_by + created_by_name depuis profiles.full_name ou email)
create or replace function public.handle_ecos_sdd_creator()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid;
  v_full_name text;
  v_email text;
begin
  v_uid := coalesce(new.created_by, auth.uid());
  new.created_by := v_uid;

  if v_uid is not null and (new.created_by_name is null or trim(new.created_by_name) = '') then
    select p.full_name, p.email
      into v_full_name, v_email
    from public.profiles p
    where p.id = v_uid;

    if v_email is null then
      select u.email
        into v_email
      from auth.users u
      where u.id = v_uid;
    end if;

    new.created_by_name := coalesce(nullif(trim(v_full_name), ''), v_email);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_ecos_sdd_set_creator on public.ecos_sdd;
create trigger trg_ecos_sdd_set_creator
  before insert on public.ecos_sdd
  for each row execute function public.handle_ecos_sdd_creator();

-- =============================================================================
-- 4. TABLE : ecos_cases (Cas ECOS analysés & importations IA)
-- =============================================================================

create table if not exists public.ecos_cases (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  sdd_id uuid references public.ecos_sdd(id) on delete set null,
  sdd_codes text[] not null default '{}',
  specialty text not null,
  domain text, -- ex: "Entretien / Interrogatoire", "Stratégie diagnostique", "Urgence", "Annonce"
  difficulty text not null default 'intermediaire'
    check (difficulty in ('debutant', 'intermediaire', 'avance')),
  duration_minutes integer not null default 8 check (duration_minutes > 0),
  source_filename text,
  source_storage_path text,
  raw_content text,
  student_instructions text,
  patient_script text,
  examiner_grid jsonb not null default '[]'::jsonb,
  ai_analysis jsonb not null default '{}'::jsonb,
  tags text[] not null default '{}',
  vr_compatible boolean not null default false,
  folder text not null default 'ECOS facultaire'
    check (folder in ('ECOS facultaire', 'ECOS TACFA', 'ECOS CCA', 'ECOS IA')),
  status text not null default 'brouillon'
    check (status in ('brouillon', 'analyse_ia', 'valide', 'archive')),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.ecos_cases is 'Banque de cas ECOS importés et analysés par IA';

create index if not exists idx_ecos_cases_sdd_id on public.ecos_cases(sdd_id);
create index if not exists idx_ecos_cases_specialty on public.ecos_cases(specialty);
create index if not exists idx_ecos_cases_status on public.ecos_cases(status);
create index if not exists idx_ecos_cases_folder on public.ecos_cases(folder);
create index if not exists idx_ecos_cases_tags on public.ecos_cases using gin(tags);
create index if not exists idx_ecos_cases_sdd_codes on public.ecos_cases using gin(sdd_codes);

create trigger trg_ecos_cases_updated_at
  before update on public.ecos_cases
  for each row execute function public.handle_updated_at();

-- =============================================================================
-- 5. TABLE : ai_prompts (Promptothèque IA pédagogique)
-- =============================================================================

create table if not exists public.ai_prompts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  category text not null default 'analyse_ecos'
    check (category in (
      'analyse_ecos',
      'scenarisation_vr',
      'patient_virtuel',
      'debriefing',
      'autre'
    )),
  prompt_template text not null,
  system_instruction text,
  variables jsonb not null default '[]'::jsonb,
  recommended_model text not null default 'gemini-3.5-flash-lite',
  tags text[] not null default '{}',
  is_public boolean not null default true,
  is_favorite boolean not null default false,
  usage_count integer not null default 0 check (usage_count >= 0),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.ai_prompts is 'Bibliothèque de prompts pédagogiques et IA pour les ECOS et la VR médicale';

create index if not exists idx_ai_prompts_category on public.ai_prompts(category);
create index if not exists idx_ai_prompts_created_by on public.ai_prompts(created_by);
create index if not exists idx_ai_prompts_tags on public.ai_prompts using gin(tags);

create trigger trg_ai_prompts_updated_at
  before update on public.ai_prompts
  for each row execute function public.handle_updated_at();

-- =============================================================================
-- 6. TABLES : media_folders & media_files (Arborescence Médiathèque Clinique)
-- =============================================================================

create table if not exists public.media_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  parent_id uuid references public.media_folders(id) on delete cascade,
  description text,
  specialty text,
  color text not null default '#06B6D4',
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.media_folders is 'Arborescence hiérarchique des dossiers de la médiathèque clinique';

-- Unicité du nom de dossier au sein d'un même dossier parent (y compris à la racine)
create unique index if not exists uq_media_folders_root_name
  on public.media_folders(lower(name))
  where parent_id is null;

create unique index if not exists uq_media_folders_parent_name
  on public.media_folders(parent_id, lower(name))
  where parent_id is not null;

create index if not exists idx_media_folders_parent_id on public.media_folders(parent_id);

create trigger trg_media_folders_updated_at
  before update on public.media_folders
  for each row execute function public.handle_updated_at();

create table if not exists public.media_files (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references public.media_folders(id) on delete set null,
  ecos_case_id uuid references public.ecos_cases(id) on delete set null,
  sdd_id uuid references public.ecos_sdd(id) on delete set null,
  title text not null,
  description text,
  exam_type text not null default 'autre'
    check (exam_type in (
      'ecg',
      'radiographie',
      'scanner',
      'irm',
      'echographie',
      'biologie',
      'endoscopie',
      'dermatologie',
      'auscultation_audio',
      'video_clinique',
      'document_pdf',
      'autre'
    )),
  storage_bucket text not null default 'clinical-media',
  storage_path text not null unique,
  mime_type text,
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  clinical_findings text,
  is_anonymized boolean not null default true,
  tags text[] not null default '{}',
  uploaded_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.media_files is 'Examens médicaux anonymisés stockés dans Supabase Storage';

create index if not exists idx_media_files_folder_id on public.media_files(folder_id);
create index if not exists idx_media_files_ecos_case_id on public.media_files(ecos_case_id);
create index if not exists idx_media_files_sdd_id on public.media_files(sdd_id);
create index if not exists idx_media_files_exam_type on public.media_files(exam_type);
create index if not exists idx_media_files_tags on public.media_files using gin(tags);

create trigger trg_media_files_updated_at
  before update on public.media_files
  for each row execute function public.handle_updated_at();

-- =============================================================================
-- 7. POLITIQUES DE SÉCURITÉ ROW LEVEL SECURITY (RLS)
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.ecos_sdd enable row level security;
alter table public.ecos_cases enable row level security;
alter table public.ai_prompts enable row level security;
alter table public.media_folders enable row level security;
alter table public.media_files enable row level security;

-- ---- RLS : profiles ----
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id or public.is_admin())
  with check (
    (auth.uid() = id and role <> 'admin')
    or public.is_admin()
  );

-- ---- RLS : ecos_sdd ----
drop policy if exists "ecos_sdd_select_authenticated" on public.ecos_sdd;
create policy "ecos_sdd_select_authenticated"
  on public.ecos_sdd for select
  to authenticated
  using (true);

drop policy if exists "ecos_sdd_insert_authenticated" on public.ecos_sdd;
create policy "ecos_sdd_insert_authenticated"
  on public.ecos_sdd for insert
  to authenticated
  with check (auth.uid() is not null);

drop policy if exists "ecos_sdd_update_authenticated" on public.ecos_sdd;
create policy "ecos_sdd_update_authenticated"
  on public.ecos_sdd for update
  to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

drop policy if exists "ecos_sdd_delete_owner_or_admin" on public.ecos_sdd;
create policy "ecos_sdd_delete_owner_or_admin"
  on public.ecos_sdd for delete
  to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- ---- RLS : ecos_cases ----
drop policy if exists "ecos_cases_select_authenticated" on public.ecos_cases;
create policy "ecos_cases_select_authenticated"
  on public.ecos_cases for select
  to authenticated
  using (true);

drop policy if exists "ecos_cases_insert_authenticated" on public.ecos_cases;
create policy "ecos_cases_insert_authenticated"
  on public.ecos_cases for insert
  to authenticated
  with check (created_by = auth.uid() or created_by is null);

drop policy if exists "ecos_cases_update_owner_or_admin" on public.ecos_cases;
create policy "ecos_cases_update_owner_or_admin"
  on public.ecos_cases for update
  to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

drop policy if exists "ecos_cases_delete_owner_or_admin" on public.ecos_cases;
create policy "ecos_cases_delete_owner_or_admin"
  on public.ecos_cases for delete
  to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- ---- RLS : ai_prompts ----
drop policy if exists "ai_prompts_select_public_or_own" on public.ai_prompts;
create policy "ai_prompts_select_public_or_own"
  on public.ai_prompts for select
  to authenticated
  using (is_public = true or created_by = auth.uid() or public.is_admin());

drop policy if exists "ai_prompts_insert_authenticated" on public.ai_prompts;
create policy "ai_prompts_insert_authenticated"
  on public.ai_prompts for insert
  to authenticated
  with check (created_by = auth.uid() or created_by is null);

drop policy if exists "ai_prompts_update_owner_or_admin" on public.ai_prompts;
create policy "ai_prompts_update_owner_or_admin"
  on public.ai_prompts for update
  to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

drop policy if exists "ai_prompts_delete_owner_or_admin" on public.ai_prompts;
create policy "ai_prompts_delete_owner_or_admin"
  on public.ai_prompts for delete
  to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- ---- RLS : media_folders ----
drop policy if exists "media_folders_select_authenticated" on public.media_folders;
create policy "media_folders_select_authenticated"
  on public.media_folders for select
  to authenticated
  using (true);

drop policy if exists "media_folders_insert_authenticated" on public.media_folders;
create policy "media_folders_insert_authenticated"
  on public.media_folders for insert
  to authenticated
  with check (created_by = auth.uid() or created_by is null);

drop policy if exists "media_folders_update_owner_or_admin" on public.media_folders;
create policy "media_folders_update_owner_or_admin"
  on public.media_folders for update
  to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

drop policy if exists "media_folders_delete_owner_or_admin" on public.media_folders;
create policy "media_folders_delete_owner_or_admin"
  on public.media_folders for delete
  to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- ---- RLS : media_files ----
drop policy if exists "media_files_select_authenticated" on public.media_files;
create policy "media_files_select_authenticated"
  on public.media_files for select
  to authenticated
  using (true);

drop policy if exists "media_files_insert_authenticated" on public.media_files;
create policy "media_files_insert_authenticated"
  on public.media_files for insert
  to authenticated
  with check (uploaded_by = auth.uid() or uploaded_by is null);

drop policy if exists "media_files_update_owner_or_admin" on public.media_files;
create policy "media_files_update_owner_or_admin"
  on public.media_files for update
  to authenticated
  using (uploaded_by = auth.uid() or public.is_admin())
  with check (uploaded_by = auth.uid() or public.is_admin());

drop policy if exists "media_files_delete_owner_or_admin" on public.media_files;
create policy "media_files_delete_owner_or_admin"
  on public.media_files for delete
  to authenticated
  using (uploaded_by = auth.uid() or public.is_admin());

-- =============================================================================
-- 8. SUPABASE STORAGE : Bucket 'clinical-media' & Politiques RLS
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'clinical-media',
  'clinical-media',
  false,
  52428800, -- 50 Mo max par fichier
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/dicom',
    'application/pdf',
    'audio/mpeg',
    'audio/wav',
    'audio/ogg',
    'video/mp4',
    'video/webm'
  ]
)
on conflict (id) do nothing;

drop policy if exists "clinical_media_select_authenticated" on storage.objects;
create policy "clinical_media_select_authenticated"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'clinical-media');

drop policy if exists "clinical_media_insert_authenticated" on storage.objects;
create policy "clinical_media_insert_authenticated"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'clinical-media'
    and auth.uid() is not null
  );

drop policy if exists "clinical_media_update_owner_or_admin" on storage.objects;
create policy "clinical_media_update_owner_or_admin"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'clinical-media'
    and (owner = auth.uid() or public.is_admin())
  );

drop policy if exists "clinical_media_delete_owner_or_admin" on storage.objects;
create policy "clinical_media_delete_owner_or_admin"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'clinical-media'
    and (owner = auth.uid() or public.is_admin())
  );

-- =============================================================================
-- 9. SUPABASE REALTIME : Activation de la synchronisation temps réel
-- =============================================================================

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ecos_sdd'
  ) then
    alter publication supabase_realtime add table public.ecos_sdd;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ecos_cases'
  ) then
    alter publication supabase_realtime add table public.ecos_cases;
  end if;
end
$$;
