-- =============================================================================
-- UNIVEReSANTE VR — Migration 007 : Catégories dynamiques pour la Promptothèque IA
-- Assouplit la contrainte CHECK sur `public.prompts_library.category` pour
-- autoriser la création libre de catégories personnalisées (non vides)
-- tout en conservant les 4 catégories natives.
-- =============================================================================

alter table public.prompts_library
  drop constraint if exists prompts_library_category_check;

update public.prompts_library
  set category = 'Simulation Patient / Script d''acteur'
  where category = 'Patient standardisé / Script d''acteur';

alter table public.prompts_library
  add constraint prompts_library_category_check
  check (char_length(trim(category)) > 0);
