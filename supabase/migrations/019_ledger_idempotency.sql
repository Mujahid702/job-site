-- ==========================================================
-- 019_ledger_idempotency.sql
-- ==========================================================

-- 1. Create learning_vault table if not exists (certificates management)
CREATE TABLE IF NOT EXISTS public.learning_vault (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  issuer TEXT NOT NULL,
  issue_date DATE,
  credential_id TEXT,
  verification_url TEXT,
  pdf_url TEXT,
  status TEXT DEFAULT 'Pending',
  confidence_score INTEGER,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.learning_vault ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can operate on own learning vault" ON public.learning_vault;
CREATE POLICY "Users can operate on own learning vault" ON public.learning_vault
  FOR ALL USING (auth.uid()::text = user_id::text OR user_id = 'guest-user' OR public.is_admin());

-- 2. Create career_ledger table if not exists (reward logs)
CREATE TABLE IF NOT EXISTS public.career_ledger (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  xp_earned INTEGER NOT NULL,
  pri_increase INTEGER NOT NULL,
  badge_unlocked TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.career_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own career ledger" ON public.career_ledger;
CREATE POLICY "Users can view own career ledger" ON public.career_ledger
  FOR ALL USING (auth.uid()::text = user_id::text OR user_id = 'guest-user' OR public.is_admin());

-- 3. Add idempotency_key column to public.career_ledger to enforce unique transactions
ALTER TABLE public.career_ledger 
ADD COLUMN IF NOT EXISTS idempotency_key text UNIQUE;
