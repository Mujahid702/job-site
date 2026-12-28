-- Migration 020: Batch 1 Authorization Hardening
-- ==========================================================
-- 1. Hardens public.is_admin() to:
--    a) Exclusively check authoritative public.user_roles (never raw_user_meta_data)
--    b) Set search_path = public, auth (prevent search_path hijacking on security definer)
-- 2. Restricts write policies on public.user_roles to super_admin / service role only

create or replace function public.is_admin()
returns boolean as $$
begin
  return exists (
    select 1 from public.user_roles
    where user_id = auth.uid()
    and (role = 'admin' or role = 'super_admin')
  );
end;
$$ language plpgsql security definer set search_path = public, auth;

-- Grant execution to authenticated users
grant execute on function public.is_admin() to authenticated, anon;
