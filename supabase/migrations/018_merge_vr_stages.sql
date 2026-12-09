-- =============================================================================
-- UniverESante VR — Migration 018 : Restructuration du pipeline VR (3 étapes)
--
-- Nouvelle chronologie 100 % homogène :
--   - Étape 0 : 'non_selectionne'       (Non sélectionné — hors parcours / à pourvoir)
--   - Étape 1 : 'en_cours_de_creation'  (En cours de création — fusion des anciennes étapes 1, 2 et 3)
--   - Étape 2 : 'recette_clinique'      (Test pédagogique — ancienne étape 4)
--   - Étape 3 : 'publie'                (Validé / Casque — ancienne étape 5, conserve validation_date)
--
-- Migration sans perte de données et entièrement ré-exécutable (idempotente).
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

-- 1. Supprime temporairement toute ancienne contrainte CHECK sur `public.ecos_sdd.vr_status`
do $$
declare
  c_name text;
begin
  for c_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'ecos_sdd'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%vr_status%'
  loop
    execute format('alter table public.ecos_sdd drop constraint if exists %I', c_name);
  end loop;
end $$;

alter table public.ecos_sdd
  drop constraint if exists ecos_sdd_vr_status_check;

-- 2. Garantit les colonnes utilisées par la détection des fiches vierges (idempotent)
alter table public.ecos_sdd
  add column if not exists created_by_name text;

alter table public.ecos_sdd
  add column if not exists vr_scenario_summary text;

alter table public.ecos_sdd
  add column if not exists metadata jsonb not null default '{}'::jsonb;

-- 3. Migre les données existantes sans aucune perte
-- 3a. Si d'anciennes fiches de référence vierges étaient encore en 'a_definir',
--     elles restent en 'non_selectionne' (étape 0).
update public.ecos_sdd
set vr_status = 'non_selectionne'
where vr_status = 'a_definir'
  and created_by is null
  and (created_by_name is null or trim(created_by_name) = '')
  and (vr_scenario_summary is null or trim(vr_scenario_summary) = '')
  and lower(coalesce(metadata ->> 'is_vr_scenario', 'false')) <> 'true';

-- 3b. Fusionne les anciennes étapes 1 ('a_definir'), 2 ('scenarisation') et 3 ('en_production')
--     vers la nouvelle Étape 1 : 'en_cours_de_creation'.
update public.ecos_sdd
set vr_status = 'en_cours_de_creation'
where vr_status in ('a_definir', 'scenarisation', 'en_production');

-- 3c. Normalise d'éventuelles valeurs héritées ('archive' ou autre) vers 'non_selectionne'
--     afin que la contrainte CHECK stricte s'applique sans erreur.
update public.ecos_sdd
set vr_status = 'non_selectionne'
where vr_status is null
   or vr_status not in (
     'non_selectionne',
     'en_cours_de_creation',
     'recette_clinique',
     'publie'
   );

-- 4. Recrée la contrainte CHECK avec uniquement les 4 statuts canoniques
alter table public.ecos_sdd
  add constraint ecos_sdd_vr_status_check
  check (vr_status in (
    'non_selectionne',
    'en_cours_de_creation',
    'recette_clinique',
    'publie'
  ));

alter table public.ecos_sdd
  alter column vr_status set default 'non_selectionne';

comment on column public.ecos_sdd.vr_status is
  'Statut du pipeline VR : non_selectionne (0), en_cours_de_creation (1), recette_clinique (2), publie (3).';

-- 5. Recharge immédiatement le cache de schéma PostgREST
notify pgrst, 'reload schema';

-- 6. Vérification de la répartition des statuts après migration
select vr_status, count(*) as total
from public.ecos_sdd
group by vr_status
order by
  case vr_status
    when 'non_selectionne' then 0
    when 'en_cours_de_creation' then 1
    when 'recette_clinique' then 2
    when 'publie' then 3
    else 99
  end;
