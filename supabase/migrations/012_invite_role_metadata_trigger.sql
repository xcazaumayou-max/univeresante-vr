-- =============================================================================
-- UNIVEReSANTE VR — Migration 012 : Attribution automatique du rôle sur invitation
--
-- Met à jour le trigger public.handle_new_user() sur auth.users :
--   1. Si l'e-mail est 'admin@univeresante.fr' -> 'super_admin' (exclusif)
--   2. Si raw_user_meta_data->>'role' existe et vaut 'editeur' ou 'lecteur'
--      (ex: invitation envoyée par le Super-Admin via /api/invite)
--      -> insère ce rôle directement dans public.profiles.role
--   3. Sinon (inscription libre standard) -> attribue par défaut 'lecteur'
--
-- Exécutez ce script dans le SQL Editor de votre projet Supabase.
-- =============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  assigned_role text;
begin
  requested_role := lower(trim(coalesce(new.raw_user_meta_data ->> 'role', '')));

  if lower(coalesce(new.email, '')) = 'admin@univeresante.fr' then
    assigned_role := 'super_admin';
  elsif requested_role in ('editeur', 'lecteur') then
    assigned_role := requested_role;
  else
    assigned_role := 'lecteur';
  end if;

  insert into public.profiles (id, email, full_name, role, institution, specialty)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    assigned_role,
    new.raw_user_meta_data ->> 'institution',
    new.raw_user_meta_data ->> 'specialty'
  )
  on conflict (id) do update
    set email = excluded.email,
        role = case
          when lower(coalesce(excluded.email, '')) = 'admin@univeresante.fr' then 'super_admin'
          when requested_role in ('editeur', 'lecteur') then requested_role
          else public.profiles.role
        end,
        updated_at = timezone('utc', now());

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
