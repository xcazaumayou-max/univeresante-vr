-- =============================================================================
-- UniverESante VR — Migration 002 : Traçabilité du créateur sur public.ecos_sdd
-- Exécutez ce court script dans le SQL Editor de Supabase si votre table
-- public.ecos_sdd existe déjà.
-- =============================================================================

-- 1. Ajoute la colonne created_by_name et garantit le lien created_by -> auth.users(id)
alter table public.ecos_sdd
  add column if not exists created_by_name text;

alter table public.ecos_sdd
  alter column created_by set default auth.uid();

alter table public.ecos_sdd
  drop constraint if exists ecos_sdd_created_by_fkey;

alter table public.ecos_sdd
  add constraint ecos_sdd_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;

-- 2. Trigger automatique à l'insertion : renseigne created_by (auth.uid())
--    et created_by_name (profiles.full_name, repli sur email)
create or replace function public.handle_ecos_sdd_creator()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid;
  v_full_name text;
  v_email text;
begin
  v_uid := coalesce(new.created_by, auth.uid());
  new.created_by := v_uid;

  if v_uid is not null and (new.created_by_name is null or trim(new.created_by_name) = '') then
    select p.full_name, p.email
      into v_full_name, v_email
    from public.profiles p
    where p.id = v_uid;

    if v_email is null then
      select u.email
        into v_email
      from auth.users u
      where u.id = v_uid;
    end if;

    new.created_by_name := coalesce(nullif(trim(v_full_name), ''), v_email);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_ecos_sdd_set_creator on public.ecos_sdd;
create trigger trg_ecos_sdd_set_creator
  before insert on public.ecos_sdd
  for each row execute function public.handle_ecos_sdd_creator();

-- 3. Rétro-remplissage des lignes existantes à partir de public.profiles / auth.users
update public.ecos_sdd s
set created_by_name = coalesce(nullif(trim(p.full_name), ''), p.email, u.email)
from auth.users u
left join public.profiles p on p.id = u.id
where s.created_by = u.id
  and (s.created_by_name is null or trim(s.created_by_name) = '');
