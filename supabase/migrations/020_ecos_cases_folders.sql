-- =============================================================================
-- Migration 020 : Classement des stations ECOS en 4 sous-dossiers
--   - 'ECOS facultaire'
--   - 'ECOS TACFA'
--   - 'ECOS CCA'
--   - 'ECOS IA'
-- Script 100 % idempotent / ré-exécutable sans perte ni écrasement de données.
-- =============================================================================

-- 1. Ajout de la colonne `folder` (sans écraser les valeurs déjà classées)
alter table public.ecos_cases
  add column if not exists folder text;

-- 2. Rétro-remplissage cohérent uniquement pour les fiches sans dossier valide :
--    - Fiches issues du générateur IA STECOS -> 'ECOS IA'
--    - Toutes les autres fiches existantes   -> 'ECOS facultaire'
update public.ecos_cases
set folder = case
  when (ai_analysis ? 'stecos_station')
    or coalesce(source_filename, '') ilike 'Génération IA STECOS%'
    or coalesce(source_filename, '') ilike '%STECOS%'
    or ('Généré IA' = any(coalesce(tags, '{}'::text[])))
  then 'ECOS IA'
  else 'ECOS facultaire'
end
where folder is null
   or trim(folder) = ''
   or folder not in ('ECOS facultaire', 'ECOS TACFA', 'ECOS CCA', 'ECOS IA');

-- 3. Valeur par défaut et contrainte NOT NULL
alter table public.ecos_cases
  alter column folder set default 'ECOS facultaire',
  alter column folder set not null;

-- 4. Contrainte CHECK stricte sur les 4 dossiers officiels (ré-exécutable)
alter table public.ecos_cases
  drop constraint if exists ecos_cases_folder_check;

alter table public.ecos_cases
  add constraint ecos_cases_folder_check
  check (folder in ('ECOS facultaire', 'ECOS TACFA', 'ECOS CCA', 'ECOS IA'));

-- 5. Index dédié pour le filtrage instantané par sous-dossier
create index if not exists idx_ecos_cases_folder
  on public.ecos_cases(folder);

comment on column public.ecos_cases.folder is
  'Sous-dossier de classement de la station ECOS (ECOS facultaire, ECOS TACFA, ECOS CCA, ECOS IA)';

-- 6. Rafraîchissement du cache de schéma PostgREST
notify pgrst, 'reload schema';
