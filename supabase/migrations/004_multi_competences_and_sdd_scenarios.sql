-- =============================================================================
-- UniverESante VR — Migration 004 : Multi-compétences & Multi-scénarios par SDD
-- Permet :
--   1. D'associer plusieurs compétences ECOS (`competences text[]`) à un scénario VR
--   2. De créer plusieurs scénarios VR distincts pour une même SDD (chacun couvrant
--      des compétences différentes grâce à la règle anti-doublon).
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

-- 1. Ajoute la colonne `competences text[]` avec contrainte stricte sur les 11 valeurs
alter table public.ecos_sdd
  add column if not exists competences text[] not null default '{}'::text[];

-- Rétro-remplit `competences` à partir de `competence` sur toutes les lignes existantes
update public.ecos_sdd
set competences = array[competence]::text[]
where cardinality(competences) = 0
  and competence is not null;

alter table public.ecos_sdd
  drop constraint if exists ecos_sdd_competences_check;

alter table public.ecos_sdd
  add constraint ecos_sdd_competences_check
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
  ]::text[]);

-- 2. Autorise plusieurs scénarios VR sur une même SDD (supprime l'unicité stricte)
alter table public.ecos_sdd
  drop constraint if exists ecos_sdd_sdd_number_key;

alter table public.ecos_sdd
  drop constraint if exists ecos_sdd_code_key;

-- 3. Index de performance pour les recherches par SDD et par compétences
create index if not exists idx_ecos_sdd_sdd_number on public.ecos_sdd(sdd_number);
create index if not exists idx_ecos_sdd_competences on public.ecos_sdd using gin(competences);
