-- =============================================================================
-- UNIVEReSANTE VR — Migration 019 : Suppression des catégories de Promptothèque
--   - « Génération de cas ECOS » / « Génération de cas d'ECOS »
--   - « Grille critériée d'évaluation »
--
-- 1. Supprime les prompts existants appartenant à ces deux catégories dans
--    `public.prompts_library` (ainsi que dans l'ancienne table `public.ai_prompts`
--    si elle existe).
-- 2. Met à jour les contraintes CHECK tout en conservant les catégories
--    dynamiques personnalisées dans `public.prompts_library`.
-- Script entièrement idempotent et ré-exécutable sans erreur.
-- =============================================================================

-- 1. Nettoyage de `public.prompts_library` (si la table existe)
do $$
begin
  if to_regclass('public.prompts_library') is not null then
    -- Supprime les prompts appartenant aux deux catégories retirées (variantes de casse/apostrophes)
    delete from public.prompts_library
    where lower(replace(trim(category), '’', '''')) in (
      'génération de cas ecos',
      'generation de cas ecos',
      'génération de cas d''ecos',
      'generation de cas d''ecos',
      'grille critériée d''évaluation',
      'grille criteriee d''evaluation',
      'grille d''évaluation',
      'grille d''evaluation',
      'grille_evaluation',
      'cas_clinique'
    );

    -- Recrée la contrainte CHECK : texte non vide ET exclusion des 2 catégories retirées
    alter table public.prompts_library
      drop constraint if exists prompts_library_category_check;

    alter table public.prompts_library
      add constraint prompts_library_category_check
      check (
        char_length(trim(category)) > 0
        and lower(replace(trim(category), '’', '''')) not in (
          'génération de cas ecos',
          'generation de cas ecos',
          'génération de cas d''ecos',
          'generation de cas d''ecos',
          'grille critériée d''évaluation',
          'grille criteriee d''evaluation',
          'grille d''évaluation',
          'grille d''evaluation',
          'grille_evaluation',
          'cas_clinique'
        )
      );
  end if;
end $$;

-- 2. Nettoyage éventuel de l'ancienne table `public.ai_prompts` (si présente)
do $$
begin
  if to_regclass('public.ai_prompts') is not null then
    delete from public.ai_prompts
    where category in ('grille_evaluation', 'cas_clinique');

    alter table public.ai_prompts
      drop constraint if exists ai_prompts_category_check;

    alter table public.ai_prompts
      add constraint ai_prompts_category_check
      check (category in (
        'analyse_ecos',
        'scenarisation_vr',
        'patient_virtuel',
        'debriefing',
        'autre'
      ));
  end if;
end $$;

-- 3. Recharge immédiatement le cache de schéma PostgREST
notify pgrst, 'reload schema';

-- 4. Vérification rapide des catégories restantes dans `public.prompts_library`
select category, count(*) as total
from public.prompts_library
group by category
order by category;
