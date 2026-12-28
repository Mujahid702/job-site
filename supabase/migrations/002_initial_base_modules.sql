-- Migration: 002_initial_base_modules.sql
-- Description: Sets up base RAG knowledge documents, Assessment OS tables, and Project Intelligence tables.

-- 1. Enable PGVector extension and provide UUID compatibility helper
CREATE EXTENSION IF NOT EXISTS "vector";

CREATE OR REPLACE FUNCTION public.uuid_generate_v4()
RETURNS uuid
LANGUAGE sql
AS $$ SELECT gen_random_uuid(); $$;

-- 2. Knowledge Documents Table (Base for RAG 1.0 / 2.0)
CREATE TABLE IF NOT EXISTS public.knowledge_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  category text NOT NULL CHECK (category IN ('roadmap', 'interview', 'playbook', 'guide')),
  content text NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  embedding vector(768),
  created_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.knowledge_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can select knowledge documents" ON public.knowledge_documents;
CREATE POLICY "Anyone can select knowledge documents" ON public.knowledge_documents
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admins can manage knowledge documents" ON public.knowledge_documents;
CREATE POLICY "Admins can manage knowledge documents" ON public.knowledge_documents
  FOR ALL USING (public.is_admin());

CREATE INDEX IF NOT EXISTS knowledge_documents_embedding_hnsw_idx 
  ON public.knowledge_documents USING hnsw (embedding vector_cosine_ops);

CREATE OR REPLACE FUNCTION public.match_knowledge_documents (
  query_embedding vector(768),
  match_threshold float,
  match_count int,
  filter_category text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  title text,
  category text,
  content text,
  metadata jsonb,
  similarity float
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    kd.id,
    kd.title,
    kd.category,
    kd.content,
    kd.metadata,
    1 - (kd.embedding <=> query_embedding) AS similarity
  FROM public.knowledge_documents kd
  WHERE (filter_category IS NULL OR kd.category = filter_category)
    AND 1 - (kd.embedding <=> query_embedding) > match_threshold
  ORDER BY kd.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

-- 3. Base Assessment OS Tables (needed by 009, 016, 017, 021)
CREATE TABLE IF NOT EXISTS public.assessment_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  created_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.assessment_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_slug text NOT NULL REFERENCES public.assessment_categories(slug) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  created_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.assessment_company_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  company text NOT NULL,
  role text NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 45,
  passing_percentage integer NOT NULL DEFAULT 60,
  instructions text,
  randomize_questions boolean DEFAULT false NOT NULL,
  shuffle_options boolean DEFAULT false NOT NULL,
  visibility text DEFAULT 'Free' NOT NULL CHECK (visibility IN ('Free', 'Premium')),
  attempt_limit integer DEFAULT 3,
  start_date timestamptz,
  end_date timestamptz,
  has_certificate boolean DEFAULT false NOT NULL,
  status text DEFAULT 'Active' NOT NULL CHECK (status IN ('Active', 'Archived', 'Draft')),
  created_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.assessment_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid REFERENCES public.assessment_topics(id) ON DELETE CASCADE,
  question_text text NOT NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('Easy', 'Medium', 'Hard')),
  marks integer DEFAULT 1 NOT NULL,
  explanation text,
  code_snippet text,
  is_published boolean DEFAULT true NOT NULL,
  created_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.assessment_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.assessment_questions(id) ON DELETE CASCADE,
  option_text text NOT NULL,
  is_correct boolean DEFAULT false NOT NULL,
  explanation text,
  created_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.assessment_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES public.assessment_company_templates(id) ON DELETE CASCADE,
  name text NOT NULL,
  duration_minutes integer NOT NULL,
  question_count integer NOT NULL
);

CREATE TABLE IF NOT EXISTS public.assessment_attempts (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  template_id uuid REFERENCES public.assessment_company_templates(id) ON DELETE SET NULL,
  test_type text NOT NULL CHECK (test_type IN ('Practice', 'Exam', 'Company')),
  mode text NOT NULL CHECK (mode IN ('Timed', 'Untimed')),
  started_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL,
  completed_at timestamptz,
  is_completed boolean DEFAULT false NOT NULL
);

CREATE TABLE IF NOT EXISTS public.assessment_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id text NOT NULL REFERENCES public.assessment_attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.assessment_questions(id) ON DELETE CASCADE,
  selected_option_id uuid REFERENCES public.assessment_options(id) ON DELETE SET NULL,
  answer_text text,
  is_correct boolean DEFAULT false NOT NULL,
  time_spent_seconds integer DEFAULT 0 NOT NULL,
  marked_for_review boolean DEFAULT false NOT NULL
);

CREATE TABLE IF NOT EXISTS public.assessment_results (
  attempt_id text PRIMARY KEY REFERENCES public.assessment_attempts(id) ON DELETE CASCADE,
  score_percentage numeric(5,2) NOT NULL,
  correct_count integer NOT NULL,
  incorrect_count integer NOT NULL,
  skipped_count integer NOT NULL,
  time_taken_seconds integer NOT NULL,
  passed boolean NOT NULL,
  guess_rate numeric(5,2) DEFAULT 0.00,
  confidence_score numeric(5,2) DEFAULT 100.00,
  xp_gained integer DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS public.assessment_progress (
  user_id text NOT NULL,
  topic_id uuid NOT NULL REFERENCES public.assessment_topics(id) ON DELETE CASCADE,
  questions_solved integer DEFAULT 0 NOT NULL,
  correct_answers integer DEFAULT 0 NOT NULL,
  accuracy_percentage numeric(5,2) DEFAULT 0.00 NOT NULL,
  mastery_level text DEFAULT 'Needs Improvement' NOT NULL CHECK (mastery_level IN ('Mastered', 'Moderate', 'Needs Improvement')),
  last_updated timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL,
  PRIMARY KEY (user_id, topic_id)
);

CREATE TABLE IF NOT EXISTS public.assessment_leaderboards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  template_id uuid REFERENCES public.assessment_company_templates(id) ON DELETE SET NULL,
  total_score numeric(5,2) NOT NULL,
  rank integer NOT NULL,
  updated_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.assessment_ai_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id text NOT NULL REFERENCES public.assessment_attempts(id) ON DELETE CASCADE,
  feedback_text text NOT NULL,
  weak_concepts jsonb DEFAULT '[]'::jsonb,
  practice_recommendations jsonb DEFAULT '[]'::jsonb,
  estimated_readiness_percentage numeric(5,2) DEFAULT 0.00 NOT NULL,
  created_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.assessment_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  template_id uuid NOT NULL REFERENCES public.assessment_company_templates(id) ON DELETE CASCADE,
  certificate_code text NOT NULL UNIQUE,
  issued_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.assessment_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_company_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_leaderboards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_ai_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read categories" ON public.assessment_categories;
CREATE POLICY "Allow read categories" ON public.assessment_categories FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow read topics" ON public.assessment_topics;
CREATE POLICY "Allow read topics" ON public.assessment_topics FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow read templates" ON public.assessment_company_templates;
CREATE POLICY "Allow read templates" ON public.assessment_company_templates FOR SELECT USING (status = 'Active');

DROP POLICY IF EXISTS "Allow read published questions" ON public.assessment_questions;
CREATE POLICY "Allow read published questions" ON public.assessment_questions FOR SELECT USING (is_published = true);

DROP POLICY IF EXISTS "Allow read options" ON public.assessment_options;
CREATE POLICY "Allow read options" ON public.assessment_options FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow read sections" ON public.assessment_sections;
CREATE POLICY "Allow read sections" ON public.assessment_sections FOR SELECT USING (true);

-- 4. Placement Project Tables (needed by 011, 014)
CREATE TABLE IF NOT EXISTS public.project_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  priority_skills text[] NOT NULL,
  focus text NOT NULL,
  description text NOT NULL,
  created_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.student_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  role text NOT NULL,
  company text NOT NULL,
  difficulty text NOT NULL,
  interest_area text NOT NULL,
  blueprint jsonb NOT NULL,
  readiness_checklist jsonb DEFAULT '{"planning": true, "development": false, "testing": false, "deployment": false, "documentation": false}'::jsonb NOT NULL,
  created_at timestamptz DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.project_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to target companies" ON public.project_companies;
CREATE POLICY "Allow public read access to target companies" ON public.project_companies FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow admin write access to target companies" ON public.project_companies;
CREATE POLICY "Allow admin write access to target companies" ON public.project_companies FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS "Allow users to view own project blueprints" ON public.student_projects;
CREATE POLICY "Allow users to view own project blueprints" ON public.student_projects FOR SELECT USING (user_id = auth.uid() or public.is_admin());

DROP POLICY IF EXISTS "Allow users to manage own project blueprints" ON public.student_projects;
CREATE POLICY "Allow users to manage own project blueprints" ON public.student_projects FOR ALL USING (user_id = auth.uid() or public.is_admin());
