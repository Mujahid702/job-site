-- Migration: 022_batch4_api_defense_in_depth
-- Description: Adds key_hash column and SHA-256 digest hashing for developer_api_keys to prevent plaintext token storage.

create extension if not exists "pgcrypto" with schema extensions;

-- 1. Add key_hash column
alter table public.developer_api_keys
  add column if not exists key_hash text;

-- 2. Backfill existing API keys to SHA-256 hash
update public.developer_api_keys
set key_hash = encode(extensions.digest(api_key::bytea, 'sha256'), 'hex')
where key_hash is null and api_key is not null;

-- 3. Create index for fast O(1) hash lookups
create index if not exists idx_developer_api_keys_key_hash
  on public.developer_api_keys(key_hash);

-- 4. Trigger to ensure key_hash is automatically generated on insert or update
create or replace function public.set_developer_api_key_hash()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if new.key_hash is null and new.api_key is not null then
    new.key_hash := encode(extensions.digest(new.api_key::bytea, 'sha256'), 'hex');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_set_developer_api_key_hash on public.developer_api_keys;
create trigger trg_set_developer_api_key_hash
  before insert or update on public.developer_api_keys
  for each row
  execute function public.set_developer_api_key_hash();
