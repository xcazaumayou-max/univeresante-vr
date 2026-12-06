-- =============================================================================
-- UNIVEReSANTE VR — Migration 008 : Modalités dynamiques pour la Médiathèque Clinique
-- Assouplit la contrainte CHECK sur `public.clinical_media.modality` pour
-- autoriser la création libre de nouvelles modalités d'examens médicaux
-- (ex. Échographie / Écho-Doppler, IRM, Endoscopie, Monitorage / Scope, EEG...)
-- tout en conservant les 5 modalités standard.
-- =============================================================================

alter table public.clinical_media
  drop constraint if exists clinical_media_modality_check;

alter table public.clinical_media
  add constraint clinical_media_modality_check
  check (char_length(trim(modality)) > 0);
