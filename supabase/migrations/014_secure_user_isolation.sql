-- SQL Migration: Enforce Strict Multi-Tenant Isolation & RLS Security Updates

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'copilot_memory') THEN
    EXECUTE 'ALTER TABLE public.copilot_memory ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "Users can read own copilot memory" ON public.copilot_memory';
    EXECUTE 'DROP POLICY IF EXISTS "Users can modify own copilot memory" ON public.copilot_memory';
    EXECUTE 'CREATE POLICY "Users can read own copilot memory" ON public.copilot_memory FOR SELECT USING (auth.uid()::text = user_id OR public.is_admin())';
    EXECUTE 'CREATE POLICY "Users can modify own copilot memory" ON public.copilot_memory FOR ALL USING (auth.uid()::text = user_id OR public.is_admin())';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'recruiter_templates') THEN
    EXECUTE 'ALTER TABLE public.recruiter_templates ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "Users can operate on own templates or read global templates" ON public.recruiter_templates';
    EXECUTE 'CREATE POLICY "Anyone can view own templates or global templates" ON public.recruiter_templates FOR SELECT USING (auth.uid() = user_id OR user_id IS NULL OR public.is_admin())';
    EXECUTE 'CREATE POLICY "Users can modify own templates" ON public.recruiter_templates FOR ALL USING (auth.uid() = user_id OR public.is_admin())';
  END IF;
END $$;


-- 3. Secure assessment_certificates read-all loophole
ALTER TABLE IF EXISTS public.assessment_certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read certificates" ON public.assessment_certificates;

CREATE POLICY "Allow read certificates" ON public.assessment_certificates
  FOR SELECT USING (auth.uid()::text = user_id OR public.is_admin());


-- 4. Secure recruiter-verifications storage bucket uploads
DROP POLICY IF EXISTS "Authenticated users can upload verification documents" ON storage.objects;

CREATE POLICY "Authenticated users can upload verification documents" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'recruiter-verifications' 
    AND auth.uid()::text = (regexp_split_to_array(name, '/'))[1]
  );
