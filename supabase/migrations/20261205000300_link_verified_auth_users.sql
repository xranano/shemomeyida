-- I9a (Ilo): link a Supabase Auth account to our users table once its email is verified.
-- DRAFT FOR UJERA'S REVIEW: supabase/ is Ujera's folder.
--
-- Why at verification and never at sign-up: anyone can sign up with someone else's email
-- (for example the demo email). If we linked at sign-up, that unverified account would claim
-- the real user's row. Only the owner of the inbox can verify, so linking then is safe.
--
-- Cases:
--   1. The account is already linked                      → nothing to do
--   2. A users row has this email and no account yet      → link it (this is how user-demo gets linked)
--   3. A users row has this email but another account     → leave it alone, log a warning
--   4. No users row has this email                        → create one
--
-- Not handled yet: a user changing their email address later (no email-change flow exists).

create or replace function public.link_verified_auth_user() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email     text := lower(new.email);
  v_linked_id text;
begin
  if new.email is null or new.email_confirmed_at is null then
    return new;
  end if;

  -- 1. Already linked.
  if exists (select 1 from users where auth_user_id = new.id) then
    return new;
  end if;

  -- 2. Existing row with this email and no account yet.
  update users
     set auth_user_id = new.id
   where lower(email) = v_email
     and auth_user_id is null
  returning id into v_linked_id;
  if v_linked_id is not null then
    return new;
  end if;

  -- 3. The email belongs to a row linked to a different account.
  if exists (select 1 from users where lower(email) = v_email) then
    raise warning 'link_verified_auth_user: email already linked to another account (auth user %)', new.id;
    return new;
  end if;

  -- 4. New user.
  insert into users (email, auth_user_id) values (v_email, new.id);
  return new;
end;
$$;

-- Only the trigger runs this function; no API role may call it.
revoke execute on function public.link_verified_auth_user() from public, anon, authenticated;

-- Fires when an account is created already verified (email confirmation off),
-- and when an existing account confirms its email.
create trigger on_auth_user_verified
  after insert or update of email_confirmed_at on auth.users
  for each row
  when (new.email_confirmed_at is not null)
  execute function public.link_verified_auth_user();
