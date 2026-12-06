-- =============================================================================
-- UniverESante VR — Migration 003 : Remplacement de `category` par `competence`
-- (11 domaines officiels de compétences ECOS) sans perte de données.
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

-- 1. Renomme la colonne `category` en `competence` (si pas déjà renommée)
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'ecos_sdd'
      and column_name = 'category'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'ecos_sdd'
      and column_name = 'competence'
  ) then
    alter table public.ecos_sdd rename column category to competence;
  elsif not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'ecos_sdd'
      and column_name = 'competence'
  ) then
    alter table public.ecos_sdd
      add column competence text not null default 'Stratégie diagnostique';
  end if;
end
$$;

-- 2. Migre proprement les anciennes valeurs de test vers les 11 compétences officielles
update public.ecos_sdd
set competence = case
  when competence in (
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
  ) then competence
  when competence = 'Synthèse de résultats d''examen paracliniques'
    then 'Synthèse de résultats d’examen paracliniques'
  when lower(coalesce(competence, '')) like '%urgence%'
    then 'Urgence vitale'
  when lower(coalesce(competence, '')) like '%annonce%'
    then 'Annonce/ Information au patient'
  when lower(coalesce(competence, '')) like '%examen clinique%'
    or lower(coalesce(competence, '')) like '%sémiologie%'
    then 'Examen clinique'
  when lower(coalesce(competence, '')) like '%procédure%'
    or lower(coalesce(competence, '')) like '%geste%'
    then 'Procédure'
  when lower(coalesce(competence, '')) like '%prévention%'
    or lower(coalesce(competence, '')) like '%chronique%'
    then 'Education/prévention'
  when lower(coalesce(competence, '')) like '%éthique%'
    or lower(coalesce(competence, '')) like '%entretien%'
    then 'Entretien/Interrogatoire'
  else 'Stratégie diagnostique'
end;

-- 3. Applique la valeur par défaut, NOT NULL et la contrainte CHECK stricte
alter table public.ecos_sdd
  alter column competence set default 'Stratégie diagnostique',
  alter column competence set not null;

alter table public.ecos_sdd
  drop constraint if exists ecos_sdd_competence_check;

alter table public.ecos_sdd
  add constraint ecos_sdd_competence_check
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
  ));

-- 4. Met à jour l'index associé
drop index if exists public.idx_ecos_sdd_category;
create index if not exists idx_ecos_sdd_competence on public.ecos_sdd(competence);
