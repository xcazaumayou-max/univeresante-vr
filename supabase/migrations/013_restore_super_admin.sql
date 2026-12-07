-- =============================================================================
-- UNIVEReSANTE VR — Migration 013 : Restauration du Super-Administrateur global
--
-- Recrée le compte Super-Admin avec exactement les mêmes identifiants et droits :
--   - Identifiant  : admin (interne : admin@univeresante.fr)
--   - Mot de passe : univeresante
--   - Rôle         : super_admin (édition complète + gestion exclusive des utilisateurs)
--
-- Copiez-collez et exécutez ce script dans le SQL Editor de Supabase.
-- =============================================================================

create extension if not exists pgcrypto;

-- 1. S'assure que la contrainte de rôle autorise bien 'super_admin'
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('lecteur', 'editeur', 'super_admin'));

-- 2. Restaure le compte dans auth.users, auth.identities et public.profiles
do $$
declare
  v_admin_id uuid;
  v_encrypted_pw text := crypt('univeresante', gen_salt('bf'));
begin
  select id into v_admin_id
  from auth.users
  where lower(email) = 'admin@univeresante.fr'
  limit 1;

  if v_admin_id is null then
    -- Nettoie une éventuelle ligne orpheline dans profiles avec le même e-mail
    delete from public.profiles
    where lower(email) = 'admin@univeresante.fr';

    v_admin_id := gen_random_uuid();

    insert into auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      confirmation_sent_at,
      confirmation_token,
      recovery_token,
      email_change,
      email_change_token_new,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at
    )
    values (
      '00000000-0000-0000-0000-000000000000',
      v_admin_id,
      'authenticated',
      'authenticated',
      'admin@univeresante.fr',
      v_encrypted_pw,
      now(),
      now(),
      '',
      '',
      '',
      '',
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Administrateur UNIVEReSANTE","role":"super_admin"}'::jsonb,
      now(),
      now()
    );
  else
    -- Si l'utilisateur existe encore dans auth.users, réinitialise le mot de passe et confirme l'e-mail
    update auth.users
    set encrypted_password = v_encrypted_pw,
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        confirmation_token = coalesce(confirmation_token, ''),
        recovery_token = coalesce(recovery_token, ''),
        email_change = coalesce(email_change, ''),
        email_change_token_new = coalesce(email_change_token_new, ''),
        raw_app_meta_data = coalesce(raw_app_meta_data, '{"provider":"email","providers":["email"]}'::jsonb),
        raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
          || '{"full_name":"Administrateur UNIVEReSANTE","role":"super_admin"}'::jsonb,
        updated_at = now()
    where id = v_admin_id;
  end if;

  -- Garantit la présence de l'identité 'email' dans auth.identities (indispensable pour signInWithPassword)
  if not exists (
    select 1
    from auth.identities
    where user_id = v_admin_id
      and provider = 'email'
  ) then
    insert into auth.identities (
      id,
      user_id,
      identity_data,
      provider,
      provider_id,
      last_sign_in_at,
      created_at,
      updated_at
    )
    values (
      gen_random_uuid(),
      v_admin_id,
      jsonb_build_object(
        'sub', v_admin_id::text,
        'email', 'admin@univeresante.fr',
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      v_admin_id::text,
      now(),
      now(),
      now()
    );
  end if;

  -- Garantit le profil avec le rôle exclusif 'super_admin'
  insert into public.profiles (id, email, full_name, role, institution)
  values (
    v_admin_id,
    'admin@univeresante.fr',
    'Administrateur UNIVEReSANTE',
    'super_admin',
    'UVSQ · UFR Simone Veil – Santé'
  )
  on conflict (id) do update
    set email = 'admin@univeresante.fr',
        full_name = coalesce(public.profiles.full_name, 'Administrateur UNIVEReSANTE'),
        role = 'super_admin',
        updated_at = timezone('utc', now());
end
$$;

-- 3. Vérification immédiate du compte restauré
select
  u.id,
  u.email,
  u.email_confirmed_at,
  p.full_name,
  p.role
from auth.users u
join public.profiles p on p.id = u.id
where lower(u.email) = 'admin@univeresante.fr';
