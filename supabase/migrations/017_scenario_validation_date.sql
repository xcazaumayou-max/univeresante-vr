-- ============================================================================
-- Migration 017 : Date de validation des scénarios VR (statut « Validé »)
-- Ajoute la colonne `validation_date` (DATE, nullable) sur `public.ecos_sdd`
-- + index dédié pour les filtres par période / campagne et le tri chronologique.
-- Script entièrement idempotent et ré-exécutable sans erreur.
-- ============================================================================

alter table public.ecos_sdd
  add column if not exists validation_date date;

comment on column public.ecos_sdd.validation_date is
  'Date de validation du scénario VR (statut publie / Validé). Modifiable librement par les éditeurs et super-administrateurs.';

create index if not exists idx_ecos_sdd_validation_date
  on public.ecos_sdd (validation_date desc nulls last)
  where vr_status = 'publie';

-- Recharge le cache de schéma PostgREST immédiatement
notify pgrst, 'reload schema';

-- Vérification rapide
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'ecos_sdd'
  and column_name = 'validation_date';
