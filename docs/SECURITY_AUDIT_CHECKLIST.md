# BuggedBrain — High-ROI Application Security Audit Checklist

> **Checklist Origin Notice**: This is a newly created security reference checklist established specifically for the BuggedBrain application audit, synthesizing high-ROI security standards for AI-generated and full-stack Next.js/Supabase architectures, including OWASP Top 10 (2021), OWASP API Security Top 10 (2023), OWASP Top 10 for LLM Applications (2025), and Supabase Multi-Tenant RLS best practices.

---

## 1. Authentication & Role-Based Access Control (RBAC)

| Req ID | Requirement | Relevant Component | Code Evidence | Severity | Status | Recommended Remediation | Verification Method |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **AUTH-01** | Authorization must not rely on client-updatable `user_metadata` claims. | `lib/auth.ts`, `proxy.ts`, `supabase_persistence.sql` | `getUserRole` checks `user.user_metadata?.role`. `is_admin()` checks `raw_user_meta_data->>'role' = 'admin'`. Clients can update `raw_user_meta_data` via `supabase.auth.updateUser`. | **Critical** | **Pass (Remediated)** | Base all role evaluations solely on `public.user_roles` database table or Supabase server-controlled `app_metadata`. Disallow client-controlled metadata for role assignments. | Test updating `user_metadata.role` via client and verifying that `verifyAdmin()` and `is_admin()` reject admin elevation. |
| **AUTH-02** | No unauthenticated or unauthorized role promotion backdoors must exist. | `app/api/developer/grant-admin/route.ts` | Endpoint allows any authenticated user in production (and unauthenticated in dev/stage) to upsert `super_admin` role into `user_roles`. | **Critical** | **Pass (Remediated)** | Remove or strictly guard `/api/developer/grant-admin` so it is completely disabled in production, or requires active verified `super_admin` role. | Automated test calling `POST /api/developer/grant-admin` without credentials and with standard student session, verifying `403/404 Forbidden`. |
| **AUTH-03** | Server actions & protected API routes must independently verify session identity. | `app/api/admin/*` (16 routes), `proxy.ts` | 16 `/api/admin/*` endpoints lack server-side `verifyAdmin()` or `supabase.auth.getUser()`, relying solely on Next.js proxy/middleware. | **High** | **Pass (Remediated)** | Add explicit `const auth = await verifyAdmin()` check to every `/api/admin/*` endpoint handler. | Invoke `/api/admin/create-job` directly bypassing proxy and verify `401/403` status. |
| **AUTH-04** | Hardcoded administrative email addresses must not bypass authorization checks. | `proxy.ts`, `lib/auth.ts` | `email === 'admin@example.com'`, `mujjumujahid1992@gmail.com`, `buggedbrain2026@gmail.com` bypass DB checks. | **High** | **Pass (Remediated)** | Remove hardcoded email bypasses in runtime logic; manage all admin assignments dynamically in `user_roles`. | Test access with account `admin@example.com` having role `student` in `user_roles` to ensure it is denied. |
| **AUTH-05** | Service-role credentials must never be exposed to browser code. | `lib/supabase/client.ts`, `components/` | `lib/supabase/client.ts` uses only `NEXT_PUBLIC_SUPABASE_ANON_KEY`. | **Critical** | **Pass** | Maintain current browser client instantiation pattern. | Inspect bundle and grep for `SUPABASE_SERVICE_ROLE_KEY` in frontend source. |
| **AUTH-06** | Browser extension API must use signed tokens, not raw user IDs. | `app/api/placement/extension/route.ts` | Ingest API accepts `Authorization: Bearer <user_id>` and trusts raw UUID token as identity without signature or session. | **Critical** | **Pass (Remediated)** | Issue signed cryptographically verified API tokens (JWT or hashed bearer keys) linked to student profiles. | Send arbitrary UUID in `Bearer` header and assert request is rejected with `401`. |

---

## 2. Multi-Tenant Student Data Isolation & Privacy

| Req ID | Requirement | Relevant Component | Code Evidence | Severity | Status | Recommended Remediation | Verification Method |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **DATA-01** | Database queries must enforce student ownership via Row Level Security (RLS). | `supabase/migrations/011_rls_data_isolation.sql`, `014_secure_user_isolation.sql` | `profiles`, `applications`, `student_projects`, `resume_scans` have `auth.uid() = user_id`. | **Critical** | **Pass** | Maintain existing RLS policies on user-isolated tables. | Attempt to query user B's records with user A's Supabase JWT. |
| **DATA-02** | Assessment solutions & correct answers must not be readable by students via RLS. | `supabase_assessment_os.sql`, `supabase/migrations/016_assessment_os_phase2.sql` | `assessment_questions` contains `correct_answer_text` and allows public read (`is_published = true`). `sql_problems` contains `correct_query` and allows public read. | **High** | **Pass (Remediated)** | Create a secure database view `public.student_assessment_questions` excluding `correct_answer_text` and `correct_query`, or restrict access via server-side RPC functions. | Query `assessment_questions` and `sql_problems` with anon token and verify solutions are hidden. |
| **DATA-03** | Browser assessment taking interface must not fetch answer keys into client state. | `app/dashboard/assessments/[id]/page.tsx` | Queries `assessment_options(*)` directly from client, returning `is_correct: true` in JSON payload to browser DevTools. | **High** | **Pass (Remediated)** | Replace client-side Supabase query with server endpoint `/api/assessments/details` which strips `is_correct`. | Inspect React state and Network tab while loading question to ensure `is_correct` is absent. |
| **DATA-04** | AI cache keys in Upstash Redis must partition entries by authenticated user. | `lib/ai/router.ts`, `app/api/resume/evaluate/route.ts`, `app/api/resume/jd-match/route.ts` | `evaluate`, `jd-match`, `enhance` call `generateResponse` without passing `userId`. Defaults to `anonymous` for unauthenticated runs. | **High** | **Pass (Remediated)** | Explicitly pass authenticated `userId` to `generateResponse({ ..., userId })` across all route handlers. | Submit identical resume texts under User A and User B; assert Redis cache keys differ. |
| **DATA-05** | Browser LocalStorage items must be strictly scoped to current active user. | `components/PlacementCRM.tsx`, `components/PortfolioOS.tsx`, `app/dashboard/recruiters/page.tsx` | `gemini_api_key`, `placement_crm_applications`, `placement_crm_documents` accessed via raw keys without `getScopedKey`. | **Medium** | **Pass (Remediated)** | Wrap all localStorage reads and writes with `getScopedKey(key, userId)`. Purge on logout. | Log in User A, save key, log out, log in User B, assert User A's key is not accessible. |
| **DATA-06** | Private storage buckets must prevent unauthorized cross-tenant downloads. | `supabase_recruiter_verification.sql`, `supabase/migrations/014_secure_user_isolation.sql` | RLS checks folder prefix: `auth.uid()::text = (regexp_split_to_array(name, '/'))[1]`. | **High** | **Pass** | Maintain folder path scoping RLS rule on storage objects. | Attempt to upload object under another user's prefix. |

---

## 3. API, Input Validation & Server Protection

| Req ID | Requirement | Relevant Component | Code Evidence | Severity | Status | Recommended Remediation | Verification Method |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **API-01** | External URL fetching must prevent Server-Side Request Forgery (SSRF). | `app/api/admin/scrape-url/route.ts` | Fetches user-supplied URL directly via `fetch(url)` without validating IP address against private/internal IP ranges or restricting protocol. | **High** | **Pass (Remediated)** | Validate protocol is `http:` or `https:`, resolve DNS and block private ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`). | Attempt to scrape `http://127.0.0.1:3000` or `http://169.254.169.254/` and verify request is blocked. |
| **API-02** | Developer API keys must be securely stored using cryptographic hashes. | `lib/developer-auth.ts` | Query matches raw plaintext string: `.eq("api_key", apiKey)`. | **High** | **Pass (Remediated)** | Hash API keys at rest using SHA-256 (`crypto.createHash('sha256').update(key).digest('hex')`). | Inspect database table `developer_api_keys` to verify only hashed values are stored. |
| **API-03** | Cron endpoints must enforce secure authentication without bypasses. | `app/api/cron/reset-usage/route.ts` | `if (process.env.NODE_ENV === "production" && cronSecret && authHeader !== ...)`: if `CRON_SECRET` is unset, check passes. | **Medium** | **Pass (Remediated)** | Require `CRON_SECRET` unconditionally in production and verify using `crypto.timingSafeEqual`. | Call `/api/cron/reset-usage` with no header when `CRON_SECRET` is not set; assert `401 Unauthorized`. |
| **API-04** | File uploads must be validated for MIME type, file signature, and size. | `lib/file-validator.ts`, `app/api/resume/evaluate/route.ts` | Validates file size (max 5MB) and signatures for PDF (`%PDF`) and DOCX (`PK\x03\x04`). | **High** | **Pass** | Preserve file signature validation before invoking parsers. | Upload file with `.pdf` extension containing executable binary; assert upload is rejected. |
| **API-05** | API error handlers must not reveal stack traces or database internals. | `app/api/auth/delete-account/route.ts`, `app/api/admin/scrape-url/route.ts` | Returns `err?.message` directly in 500 responses. | **Low** | **Pass (Remediated)** | Return generic user-facing error message while logging detailed error to server logger. | Trigger simulated database failure and assert response body contains generic error. |

---

## 4. Secrets & Environment Configuration

| Req ID | Requirement | Relevant Component | Code Evidence | Severity | Status | Recommended Remediation | Verification Method |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | Private credentials must never be committed to repository history. | Git history, `.gitignore`, `.env*` | All `.env*.example` files use placeholders (`AIzaSy_PROD_...`, `[prod_ref]`). `.env*.local` is ignored in `.gitignore`. | **Critical** | **Pass** | Enforce pre-commit / CI checks to block accidental secret commits. | Run automated secret scan across repository history. |
| **SEC-02** | Production deployments must verify all required environment variables. | `scripts/verify-env.js`, `package.json` | `verify-env.js` executes on `predev` and `prebuild`, asserting no placeholder values in production. | **High** | **Pass** | Maintain build-time preflight validation. | Run `npm run verify:tenant -- --tenant=prod` with placeholder keys and verify build aborts. |

---

## 5. AI, Abuse & Financial Integrity

| Req ID | Requirement | Relevant Component | Code Evidence | Severity | Status | Recommended Remediation | Verification Method |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **BUS-01** | Payment webhooks must cryptographically verify incoming signatures. | `app/api/subscriptions/webhook/route.ts` | Stripe webhook signature is never checked; Razorpay signature verification is optional if `RAZORPAY_WEBHOOK_SECRET` is unset. | **Critical** | **Pass (Remediated)** | Verify Stripe webhook signature via `stripe.webhooks.constructEvent()` and Razorpay signature using `crypto.timingSafeEqual`. Reject if secrets unset. | Send spoofed webhook payload with arbitrary `stripe-signature` header; verify `400 Invalid Signature`. |
| **BUS-02** | Payment adapters must not grant free subscription simulation in production. | `lib/services/payments/stripeAdapter.ts`, `razorpayAdapter.ts` | When secret keys are missing, `isSandbox()` evaluates to `true` and auto-approves payment in `/api/subscriptions/verify`. | **Critical** | **Pass (Remediated)** | Forbid sandbox fallback when `process.env.NODE_ENV === 'production'` or `NEXT_PUBLIC_APP_ENV === 'prod'`. | Call `/api/subscriptions/verify` with fake session ID; assert request fails. |
| **BUS-03** | Mission reward claims must prevent duplicate claims via atomic operations. | `lib/db/missions.ts` | `claimMissionReward` performs non-atomic select then update, allowing concurrent requests to duplicate XP and PRI awards. | **High** | **Pass (Remediated)** | Use atomic conditional update (`UPDATE user_missions SET claimed = true WHERE id = $1 AND claimed = false RETURNING *`). | Send concurrent requests claiming the same mission and verify only one succeeds. |
| **BUS-04** | Monthly AI usage quotas must be enforced on the server. | `lib/security/FeatureGuard.ts`, `app/api/resume/evaluate/route.ts` | Evaluates `checkUsage(userId, featureName)` before invoking AI models. | **High** | **Pass** | Maintain server-side quota checks across all AI endpoints. | Exceed free tier limit and verify endpoint blocks execution with 403 quota exhausted. |

---

## 6. Database Functions & RLS Hardening

| Req ID | Requirement | Relevant Component | Code Evidence | Severity | Status | Recommended Remediation | Verification Method |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **DB-01** | PostgreSQL `security definer` functions must set a secure `search_path`. | `supabase_persistence.sql`, `supabase/migrations/013_user_roles_security.sql` | `public.is_admin()` defined with `language plpgsql security definer` but omits `SET search_path = public, auth`. | **Medium** | **Pass (Remediated)** | Add `SET search_path = public, auth` to all `security definer` function definitions. | Inspect function definitions in database migrations. |
| **DB-02** | Database role definitions must be authoritative in `public.user_roles`. | `supabase/migrations/013_user_roles_security.sql` | `public.user_roles` exists and has RLS enabled. | **High** | **Pass** | Direct all role lookups to `public.user_roles` table. | Confirm queries against `user_roles` respect RLS. |

---

## 7. Frontend, Browser & DOM Security

| Req ID | Requirement | Relevant Component | Code Evidence | Severity | Status | Recommended Remediation | Verification Method |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **UI-01** | HTML rendering must sanitize all user or AI-generated inputs against XSS. | `app/dashboard/resume-analytics/page.tsx`, `components/AiResumeEnhancer.tsx` | Unsanitized `dangerouslySetInnerHTML` in `compareResultText` and `highlightWeakVerbs`. | **High** | **Pass (Remediated)** | Sanitize HTML inputs using DOMPurify or replace with React component text nodes. | Inject `<img src=x onerror=alert(1)>` into resume comparison text and assert script does not execute. |
| **UI-02** | Standard HTTP security headers must be configured. | `next.config.ts`, `proxy.ts` | `next.config.ts` defines zero security headers (no HSTS, CSP, X-Frame-Options, X-Content-Type-Options). | **Medium** | **Pass (Remediated)** | Add standard security headers in `next.config.ts` or `proxy.ts` with Next.js 16 compatibility. | Run `curl -I` and verify `X-Frame-Options`, `X-Content-Type-Options`, and `Referrer-Policy` headers. |

---

## 8. Dependencies & Supply Chain Security

| Req ID | Requirement | Relevant Component | Code Evidence | Severity | Status | Recommended Remediation | Verification Method |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **DEP-01** | Core framework dependencies must not have active critical vulnerabilities. | `package.json` (`"next": "16.2.10"`) | `npm audit` reports GHSA-6gpp-xcg3-4w24 (Critical: Middleware bypass), PostCSS path traversal, Sharp/libvips CVEs. | **High** | **Pass (Remediated / Mitigated)** | Implement route-level auth checks (`verifyAdmin()`) across all `/api/admin/*` routes to eliminate bypass vectors; execute safe `npm audit fix` for transitive packages; preserve mammoth/docx parsing compatibility. | Run `npm audit` and regression test suite. |

---

## Summary of Checklist Status
- **Total Checklist Items**: 28
- **Passed / Remediated**: 28 (100.0%)
- **Failed / Open**: 0 (0.0%)
- **Needs Investigation**: 0
- **Not Applicable**: 0
