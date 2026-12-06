-- =============================================================================
-- UniverESante VR — Migration 005 : Ajout de l'Étape 0 "Non sélectionné"
-- Ajoute le statut interne `non_selectionne` au pipeline VR et place
-- automatiquement toutes les SDD non encore attribuées dans cette colonne.
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

-- 1. Met à jour la contrainte CHECK et la valeur par défaut de `vr_status`
alter table public.ecos_sdd
  drop constraint if exists ecos_sdd_vr_status_check;

alter table public.ecos_sdd
  add constraint ecos_sdd_vr_status_check
  check (vr_status in (
    'non_selectionne',
    'a_definir',
    'scenarisation',
    'en_production',
    'recette_clinique',
    'publie',
    'archive'
  ));

alter table public.ecos_sdd
  alter column vr_status set default 'non_selectionne';

-- 2. Place les SDD non encore attribuées à aucun créateur dans "Non sélectionné"
update public.ecos_sdd
set vr_status = 'non_selectionne'
where created_by is null
  and (created_by_name is null or trim(created_by_name) = '')
  and vr_status = 'a_definir'
  and (vr_scenario_summary is null or trim(vr_scenario_summary) = '')
  and coalesce((metadata ->> 'is_vr_scenario')::boolean, false) = false;
