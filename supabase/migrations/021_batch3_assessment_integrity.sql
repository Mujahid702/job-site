-- Migration 021: Batch 3 - Assessment Solution Isolation & Mission Concurrency Hardening
-- Protects correct_query, is_correct, and correct_answer_text from direct client RLS extraction.
-- Adds atomic claimed column and index to user_missions.

-- ==========================================================
-- 1. Assessment Options & SQL Solution Isolation
-- ==========================================================

-- A. Restrict sql_problems SELECT to admins/service role to prevent exposing correct_query
DROP POLICY IF EXISTS "Anyone can select sql extensions" ON public.sql_problems;
DROP POLICY IF EXISTS "Admins can select sql extensions" ON public.sql_problems;

CREATE POLICY "Admins can select sql extensions" ON public.sql_problems
  FOR SELECT USING (public.is_admin());

-- B. Restrict assessment_options SELECT to admins/service role to prevent exposing is_correct
DROP POLICY IF EXISTS "Allow read options" ON public.assessment_options;
DROP POLICY IF EXISTS "Anyone can select options" ON public.assessment_options;
DROP POLICY IF EXISTS "Admins can select all options" ON public.assessment_options;

CREATE POLICY "Admins can select all options" ON public.assessment_options
  FOR SELECT USING (public.is_admin());

-- C. Create sanitized student views excluding solution/answer columns
CREATE OR REPLACE VIEW public.student_sql_problems AS
  SELECT question_id, sql_schema_seed, created_at, updated_at
  FROM public.sql_problems;

CREATE OR REPLACE VIEW public.student_assessment_options AS
  SELECT id, question_id, option_text
  FROM public.assessment_options;

CREATE OR REPLACE VIEW public.student_assessment_questions AS
  SELECT id, topic_id, subtopic_id, question_text, hints, difficulty, marks, negative_marks, is_published, type, created_at, updated_at
  FROM public.assessment_questions
  WHERE is_published = true;

-- Grant public read access to sanitized student views
GRANT SELECT ON public.student_sql_problems TO authenticated, anon;
GRANT SELECT ON public.student_assessment_options TO authenticated, anon;
GRANT SELECT ON public.student_assessment_questions TO authenticated, anon;

-- ==========================================================
-- 2. Mission Concurrency & TOCTOU Hardening
-- ==========================================================

-- Ensure claimed column exists on user_missions
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_missions' AND column_name = 'claimed'
  ) THEN
    ALTER TABLE public.user_missions ADD COLUMN claimed boolean DEFAULT false NOT NULL;
  END IF;
END $$;

-- Create composite index for atomic conditional claim updates
CREATE INDEX IF NOT EXISTS idx_user_missions_atomic_claim ON public.user_missions (id, user_id, claimed);
