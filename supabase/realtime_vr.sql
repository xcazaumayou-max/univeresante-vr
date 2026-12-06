-- =============================================================================
-- UniverESante VR — Activation Supabase Realtime pour le module Production VR
-- Exécutez ce court script dans le SQL Editor de Supabase si vous avez déjà
-- exécuté supabase/schema.sql auparavant.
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
