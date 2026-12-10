-- Stop users from changing their own role or email.
-- Column-level grants replace the blanket UPDATE grant.
-- Applied to project uqqxtdrjjvmzfqoycpdt as version 20261210100316.

revoke all on table public.profiles from anon;

revoke update on table public.profiles from authenticated;

grant select on table public.profiles to authenticated;

grant update (full_name, phone, avatar_url, updated_at)
  on table public.profiles to authenticated;

alter policy "Users can update own profile" on public.profiles
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.profiles_guard_privileged_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then
    if new.role is distinct from old.role then
      raise exception 'profiles.role can only be changed by the service role'
        using errcode = '42501';
    end if;
    if new.email is distinct from old.email then
      raise exception 'profiles.email can only be changed by the service role'
        using errcode = '42501';
    end if;
    if new.created_at is distinct from old.created_at then
      raise exception 'profiles.created_at is read-only'
        using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_guard_privileged_columns on public.profiles;

create trigger profiles_guard_privileged_columns
  before update on public.profiles
  for each row execute function public.profiles_guard_privileged_columns();
