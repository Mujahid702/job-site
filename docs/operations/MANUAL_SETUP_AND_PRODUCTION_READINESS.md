# BuggedBrain — Master Manual Setup, Credentials & Production Readiness Guide

> **Document Status**: Complete Production Audit & Operations Guide  
> **Repository**: `BuggedBrain` (Next.js 16.2.10, React 19, Supabase Auth/DB, Upstash Redis, Stripe & Razorpay)  
> **Author**: DevOps & Production Readiness Audit Team  
> **Last Verified**: October 2026

---

## 1. Executive Summary

### 1.1 Readiness Assessment
BuggedBrain has completed all 6 security hardening batches (addressing 28 security and architectural checklist items, with 77/77 regression tests passing and zero TypeScript compilation errors). The application core, database migrations, security defenses, and API routes are architecturally solid.

However, **the application cannot go live in production until you personally complete the manual dashboard configurations, third-party credentials provisioning, webhook registrations, and DNS records documented in this guide**. 

### 1.2 What Has Been Verified vs. What Requires Your Action
- **Code-Verified (Automated / In-Repo)**:
  - Database schema DDL, RLS policies, atomic claim queries, and migrations (`supabase/migrations/003_...` to `022_...`).
  - Route-level RBAC and `verifyAdmin()` checks across all `/api/admin/*` endpoints.
  - Payment signature cryptographic verification logic for Stripe (HMAC SHA-256 with timestamp tolerance) and Razorpay (constant-time HMAC).
  - Multi-tenant student data isolation, LocalStorage partitioning, and AI cache segregation.
  - SSRF protection on scraping and timing-safe authentication on cron routes.
- **Unverified (Requires External Dashboard Access)**:
  - Whether migrations have been physically executed on your live Supabase project.
  - Whether live Stripe and Razorpay accounts are activated and webhook endpoints are registered.
  - Whether production API keys for Gemini, Upstash Redis, Google OAuth, and Judge0 are configured in Vercel.
  - Whether your custom domain DNS and HTTPS certificates are provisioned.
  - Whether scheduled cron triggers are deployed in Vercel (`vercel.json` is now configured in the repository with `/api/cron/reset-usage` and daily/weekly `/api/missions/reset` jobs).

### 1.3 Key Risks to Address Before Launch
1. **Unconfigured Payment Webhooks**: If webhooks are not registered in Stripe and Razorpay dashboards with their signing secrets matching `STRIPE_WEBHOOK_SECRET` and `RAZORPAY_WEBHOOK_SECRET`, student payments will succeed at the gateway but **students will never receive premium access in BuggedBrain**.
2. **Missing Cron Triggers**: Monthly usage limits and gamification missions will never reset automatically unless a scheduler regularly calls `/api/cron/reset-usage` and `/api/missions/reset` with `Authorization: Bearer <CRON_SECRET>`.
3. **Environment Template Variable Mismatch**: `.env.example` lists `GMAIL_CLIENT_ID`, but backend routes actually query `GOOGLE_CLIENT_ID`. If configured according to the example template, Google integration will fail.
4. **Initial Administrator Bootstrap**: With developer elevation endpoints permanently locked down in Batch 1, the platform administrator must be manually provisioned in `public.user_roles`.

---

## 2. Master Prioritized Manual Action Plan

The manual actions below are strictly ordered by dependency. Complete them in sequence: **P0 -> P1 -> P2 -> P3**.

---

### Task ID: MANUAL-001 (P0 — Essential Before Production)
**Task name:** Provision Supabase Production Project & Execute Database Migrations  
**Priority:** P0  
**Why this is needed:** All platform authentication, profiles, subscriptions, assessments, and security policies depend on the live PostgreSQL database.  
**Evidence from project:** `lib/supabase/client.ts`, `lib/supabase/server.ts`, `supabase/migrations/` (22 migration files: `001`–`022`).  
**Where I need to go:** Supabase Dashboard -> https://supabase.com/dashboard  
**Prerequisites:** Supabase account.  

**Exact steps:**
1. Open the Supabase Dashboard and click **New project**.
2. Name the project `BuggedBrain-Production`, set a strong database password (store securely in a password manager), and select your target hosting region (e.g. `ap-south-1` Mumbai or `us-east-1`).
3. Navigate to **Project Settings** (gear icon) -> **API**.
4. Copy the **Project URL** and the **Project API Keys** (`anon` `public` and `service_role` `secret`).
5. Open the **SQL Editor** tab from the left sidebar.
6. Execute the versioned migrations in order from `supabase/migrations/`:
   - Run `001_initial_persistence_schema.sql` through `022_batch4_api_defense_in_depth.sql` (or use the Supabase CLI: `supabase db push`).
7. Open the **Table Editor** to confirm that the core tables exist: `user_roles`, `subscriptions`, `subscription_plans`, `assessment_questions`, `profiles`, and `developer_api_keys`.

**Exact values required:**
- Project URL: `https://[your-project-id].supabase.co`
- `NEXT_PUBLIC_SUPABASE_URL`: `https://[your-project-id].supabase.co`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: `eyJhbGciOi...` (from Project Settings -> API)
- `SUPABASE_SERVICE_ROLE_KEY`: `eyJhbGciOi...` (from Project Settings -> API)
- `DATABASE_URL`: `postgresql://postgres:[PASSWORD]@db.[your-project-id].supabase.co:5432/postgres`

**Environment:** Production, Preview, Local development  
**Verification procedure:** Run `node -e "const { createClient } = require('@supabase/supabase-js'); const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY); c.from('subscription_plans').select('*').then(r => console.log('Plans found:', r.data?.length));"`  
**Expected result:** Output confirms `Plans found: 4` (`free`, `starter`, `pro`, `ultimate`).  
**Common mistakes:** Forgetting to run migration `020`, `021`, or `022`, which will cause admin verification or assessment taking to fail.  
**Security precautions:** Never commit the `service_role` key to Git or expose it through `NEXT_PUBLIC_`.  
**Status:** UNVERIFIED — Dashboard access required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-002 (P0 — Essential Before Production)
**Task name:** Bootstrap Initial Super Administrator Account in Supabase  
**Priority:** P0  
**Why this is needed:** Batch 1 eliminated insecure self-service role promotion. Platform administrators must be seeded directly in the database.  
**Evidence from project:** `lib/auth.ts`, `proxy.ts`, `supabase/migrations/013_user_roles_security.sql`, `supabase/migrations/020_batch1_authorization_hardening.sql`.  
**Where I need to go:** Supabase Dashboard -> **Authentication** & **SQL Editor**.  
**Prerequisites:** MANUAL-001 completed; admin email address decided.  

**Exact steps:**
1. Open your BuggedBrain application in your browser (or use Supabase Dashboard -> **Authentication** -> **Users** -> **Add user** -> **Create user**).
2. Sign up with your intended administrator email address (e.g. `admin@yourdomain.com`) and choose a strong password.
3. Open Supabase Dashboard -> **SQL Editor** -> **New query**.
4. Execute the following bootstrap SQL statement:
   ```sql
   INSERT INTO public.user_roles (user_id, role)
   SELECT id, 'super_admin'
   FROM auth.users
   WHERE email = 'admin@yourdomain.com'
   ON CONFLICT (user_id) DO UPDATE SET role = 'super_admin';
   ```
5. Confirm role assignment by running:
   ```sql
   SELECT u.email, r.role, r.created_at
   FROM auth.users u
   JOIN public.user_roles r ON u.id = r.user_id
   WHERE u.email = 'admin@yourdomain.com';
   ```

**Exact values required:**
- User Email: Your administrator email.
- Role: `super_admin`.

**Environment:** Production, Staging, Local development  
**Verification procedure:** Log in to the application with this account and navigate to `/admin` or `/dashboard/admin/community`.  
**Expected result:** The page loads the admin dashboard with HTTP 200 without redirecting to `/login` or displaying 403 Forbidden.  
**Common mistakes:** Registering with a different email than the one inserted into `user_roles`.  
**Security precautions:** Use a dedicated corporate/admin email with multi-factor authentication (MFA) enabled.  
**Status:** UNVERIFIED — Dashboard access required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-003 (P0 — Essential Before Production)
**Task name:** Configure Supabase Authentication URLs & Email Redirects  
**Priority:** P0  
**Why this is needed:** Students and recruiters cannot verify emails, reset passwords, or complete OAuth login unless redirect URLs match your live domains.  
**Evidence from project:** `app/auth/callback/route.ts`, `proxy.ts`.  
**Where I need to go:** Supabase Dashboard -> **Authentication** -> **URL Configuration**.  
**Prerequisites:** MANUAL-001 completed; production domain identified.  

**Exact steps:**
1. Open Supabase Dashboard -> **Authentication** -> **URL Configuration**.
2. In the **Site URL** field, enter your production URL: `https://buggedbrain.vercel.app` (or your custom domain `https://yourdomain.com`).
3. Under **Redirect URLs**, click **Add URL** and add the following entries:
   - `http://localhost:3000/**`
   - `http://localhost:3000/auth/callback`
   - `https://buggedbrain.vercel.app/**`
   - `https://buggedbrain.vercel.app/auth/callback`
   - `https://*-<your-vercel-team>.vercel.app/**` (allows preview deployments to handle auth)
4. Click **Save**.

**Exact values required:**
- Site URL: `https://buggedbrain.vercel.app`
- Redirect URL pattern: `https://<domain>/auth/callback`

**Environment:** Production, Preview, Local development  
**Verification procedure:** Trigger a signup or password reset email in the app and inspect the destination link in the email.  
**Expected result:** The link directs to `https://<your-domain>/auth/callback?code=...` and logs in successfully.  
**Common mistakes:** Forgetting trailing wildcards `/**`, causing redirects to fail and land on `auth-code-error`.  
**Security precautions:** Never leave `*` as an unrestricted redirect URL in production.  
**Status:** UNVERIFIED — Dashboard access required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-004 (P0 — Essential Before Production)
**Task name:** Create & Configure Supabase Private Storage Bucket `recruiter-verifications`  
**Priority:** P0  
**Why this is needed:** Recruiter identity document uploads fail if the storage bucket does not exist.  
**Evidence from project:** `supabase_recruiter_verification.sql#L112-L138`, `supabase/migrations/014_secure_user_isolation.sql#L38-L45`.  
**Where I need to go:** Supabase Dashboard -> **Storage**.  
**Prerequisites:** MANUAL-001 completed.  

**Exact steps:**
1. Open Supabase Dashboard -> **Storage**.
2. Verify if the bucket `recruiter-verifications` already exists (created by migration). If not:
   - Click **New bucket**.
   - Name: `recruiter-verifications`.
   - Toggle **Public bucket** to **OFF** (Private).
   - Set **File size limit** to `5 MB` (`5242880` bytes).
   - Allowed MIME types: `image/jpeg`, `image/png`, `application/pdf`.
   - Click **Save bucket**.
3. Under **Policies**, verify that the bucket has the RLS policies defined in `014_secure_user_isolation.sql`:
   - `Admins only read verification documents`: `bucket_id = 'recruiter-verifications' AND public.is_admin()`
   - `Authenticated users can upload verification documents`: `bucket_id = 'recruiter-verifications' AND auth.uid()::text = (regexp_split_to_array(name, '/'))[1]`

**Exact values required:**
- Bucket ID: `recruiter-verifications`
- Public: `false`

**Environment:** Production, Staging  
**Verification procedure:** In Supabase Dashboard -> Storage, upload a test PDF into a folder `<your-user-id>/test.pdf`.  
**Expected result:** Upload succeeds, and file cannot be accessed publicly without a signed URL.  
**Common mistakes:** Making the bucket public, which exposes confidential recruiter tax IDs and employment documents to the internet.  
**Status:** UNVERIFIED — Dashboard access required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-005 (P0 — Essential Before Production)
**Task name:** Provision Upstash Redis Database & Configure REST Credentials  
**Priority:** P0  
**Why this is needed:** Multi-tenant AI caching, rate limiting (`@upstash/ratelimit`), and session safety rely on Upstash Redis in serverless production environments.  
**Evidence from project:** `lib/redis.ts`, `lib/rate-limit.ts`, `lib/ai/router.ts`.  
**Where I need to go:** Upstash Console -> https://console.upstash.com  
**Prerequisites:** Upstash account.  

**Exact steps:**
1. Log in to the Upstash Console.
2. Click **Create Database**.
3. Name: `buggedbrain-prod-redis`.
4. Region: Choose the region matching your Vercel/Supabase deployment (e.g. `AWS - us-east-1` or `AWS - ap-south-1`).
5. Choose **Primary** (Standard or Free tier).
6. Under the database details page, locate the **REST API** section.
7. Click the **.env** tab and copy:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`

**Exact values required:**
- `UPSTASH_REDIS_REST_URL`: `https://[your-db-id].upstash.io`
- `UPSTASH_REDIS_REST_TOKEN`: `Ap...`

**Environment:** Production, Staging, Local  
**Verification procedure:** Run `curl -X POST "[YOUR_UPSTASH_URL]/set/test_key/ok" -H "Authorization: Bearer [YOUR_UPSTASH_TOKEN]"`  
**Expected result:** Response returns `{"result":"OK"}`.  
**Common mistakes:** Copying the Redis CLI connection string instead of the REST API URL and token.  
**Security precautions:** Keep `UPSTASH_REDIS_REST_TOKEN` secret; do not prefix with `NEXT_PUBLIC_`.  
**Status:** UNVERIFIED — Dashboard access required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-006 (P0 — Essential Before Production)
**Task name:** Configure Live Stripe Credentials & Register Webhook Endpoint  
**Priority:** P0  
**Why this is needed:** Enables credit card subscriptions and automatically provisions premium features upon payment without client trust.  
**Evidence from project:** `lib/services/payments/stripeAdapter.ts`, `lib/services/payments/webhookVerification.ts`, `app/api/subscriptions/webhook/route.ts`.  
**Where I need to go:** Stripe Dashboard -> https://dashboard.stripe.com  
**Prerequisites:** Verified Stripe merchant account; live domain.  

**Exact steps:**
1. Log in to the Stripe Dashboard.
2. Toggle to **Test Mode** first (for staging verification) or **Live Mode** (for production).
3. Navigate to **Developers** -> **API keys**.
4. Copy the **Secret key** (`sk_live_...` or `sk_test_...`).
5. Navigate to **Developers** -> **Webhooks**.
6. Click **Add destination** / **Add endpoint**.
7. In **Endpoint URL**, enter: `https://buggedbrain.vercel.app/api/subscriptions/webhook` (replace with your production domain).
8. Under **Select events to listen to**, select the exact events handled by BuggedBrain:
   - `checkout.session.completed`
   - `invoice.payment_succeeded`
   - `customer.subscription.deleted`
9. Click **Add endpoint**.
10. Click the newly created webhook endpoint, reveal the **Signing secret** (`whsec_...`), and copy it.

**Exact values required:**
- `STRIPE_SECRET_KEY`: `sk_live_...` (or `sk_test_...`)
- `STRIPE_WEBHOOK_SECRET`: `whsec_...`
- Webhook URL: `https://<your-domain>/api/subscriptions/webhook`
- Handled Events: `checkout.session.completed`, `invoice.payment_succeeded`, `customer.subscription.deleted`

**Environment:** Production (Live keys), Staging/Local (Test keys)  
**Verification procedure:** Trigger a test event via Stripe CLI: `stripe trigger checkout.session.completed` or create a $1 test purchase in Test Mode.  
**Expected result:** Stripe Webhook logs show HTTP 200 response; database `subscriptions` table updates `status = 'active'`, `subscription_plan = 'pro'`.  
**Common mistakes:** Configuring webhook secret from test mode into live production or forgetting to select `customer.subscription.deleted`.  
**Security precautions:** Ensure `STRIPE_WEBHOOK_SECRET` is never committed.  
**Status:** UNVERIFIED — Dashboard access required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-007 (P0 — Essential Before Production)
**Task name:** Configure Live Razorpay Credentials & Register Webhook Endpoint  
**Priority:** P0  
**Why this is needed:** Enables UPI, Netbanking, and Card payments in INR for Indian candidates with automated webhook reconciliation.  
**Evidence from project:** `lib/services/payments/razorpayAdapter.ts`, `app/api/subscriptions/webhook/route.ts`.  
**Where I need to go:** Razorpay Dashboard -> https://dashboard.razorpay.com  
**Prerequisites:** Active Razorpay account with business KYC approved.  

**Exact steps:**
1. Log in to the Razorpay Dashboard.
2. Switch to **Test Mode** (for testing) or **Live Mode** (for production).
3. Navigate to **Settings** -> **API Keys**.
4. Click **Generate Key** (or view existing active key).
5. Copy the **Key ID** (`rzp_live_...` or `rzp_test_...`) and **Key Secret**.
6. Navigate to **Settings** -> **Webhooks**.
7. Click **Add New Webhook**.
8. Webhook URL: `https://buggedbrain.vercel.app/api/subscriptions/webhook` (replace with your production domain).
9. Secret: Generate a secure random string (e.g. using `openssl rand -hex 24`) and save it.
10. Select the exact events handled by BuggedBrain:
    - `payment.captured`
    - `order.paid`
    - `subscription.cancelled`
    - `refund.created`
11. Click **Create Webhook**.

**Exact values required:**
- `RAZORPAY_KEY_ID`: `rzp_live_...` (or `rzp_test_...`)
- `RAZORPAY_KEY_SECRET`: `live_secret_...`
- `RAZORPAY_WEBHOOK_SECRET`: The exact secret entered in step 9.
- Webhook URL: `https://<your-domain>/api/subscriptions/webhook`

**Environment:** Production (Live keys), Staging/Local (Test keys)  
**Verification procedure:** Test with Razorpay test card/UPI credentials and observe the webhook delivery log in the Razorpay dashboard.  
**Expected result:** Webhook returns HTTP 200; `subscriptions` table updates to `starter` or `pro`.  
**Common mistakes:** Using a test key in production (which `verify-env.js` flags as a warning).  
**Security precautions:** Keep `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` secure and private.  
**Status:** UNVERIFIED — Dashboard access required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-008 (P0 — Essential Before Production)
**Task name:** Generate & Configure `CRON_SECRET` and Schedule Background Jobs  
**Priority:** P0  
**Why this is needed:** Protects `/api/cron/reset-usage` and `/api/missions/reset` from unauthorized access while enabling automated monthly quota resets and daily/weekly mission rollovers.  
**Evidence from project:** `app/api/cron/reset-usage/route.ts`, `app/api/missions/reset/route.ts`.  
**Where I need to go:** Vercel Dashboard -> **Settings** -> **Cron Jobs** or external cron scheduler (e.g. Cron-Job.org / Upstash QStash).  
**Prerequisites:** Terminal with `openssl` or secure password generator.  

**Exact steps:**
1. Generate a cryptographically secure 64-character token in your terminal:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Save this token as the environment variable `CRON_SECRET` in Vercel.
3. A `vercel.json` file is already configured in the repository root for Vercel Cron. Ensure the deployment picks it up (or configure equivalent external cron triggers):
   - **Option A (Vercel Cron via existing `vercel.json`)**: Already defines:
     - Path: `/api/cron/reset-usage`, Schedule: `5 0 * * *` (Daily at 00:05 UTC, runs after mission resets)
     - Path: `/api/missions/reset?type=daily`, Schedule: `0 0 * * *` (Daily at 00:00 UTC)
     - Path: `/api/missions/reset?type=weekly`, Schedule: `0 0 * * 1` (Mondays at 00:00 UTC)
   - **Option B (External Scheduler / GitHub Actions)**: Create a recurring HTTP request hitting:
     - `GET https://<your-domain>/api/cron/reset-usage` with header `Authorization: Bearer <CRON_SECRET>`
     - `POST https://<your-domain>/api/missions/reset?type=daily` with header `Authorization: Bearer <CRON_SECRET>`
     - `POST https://<your-domain>/api/missions/reset?type=weekly` with header `Authorization: Bearer <CRON_SECRET>`

**Exact values required:**
- Variable Name: `CRON_SECRET`
- Value: 64-character hex string.

**Environment:** Production, Staging  
**Verification procedure:** Call the endpoint with curl:  
`curl -I -H "Authorization: Bearer [CRON_SECRET]" https://<your-domain>/api/cron/reset-usage`  
**Expected result:** HTTP 200 OK with JSON response indicating reset completed. Calling without the header returns HTTP 401.  
**Common mistakes:** Forgetting the `Bearer ` prefix in the Authorization header.  
**Security precautions:** If `CRON_SECRET` is unset in production, the endpoint immediately aborts with 500 to prevent open resets.  
**Status:** UNVERIFIED — External scheduler required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-009 (P1 — Essential for Core Functionality)
**Task name:** Provision Google Gemini Production API Key  
**Priority:** P1  
**Why this is needed:** Powers AI resume evaluation, job description matching, ATS scoring, and interview prep suggestions.  
**Evidence from project:** `lib/ai/gemini.ts`, `lib/ai/router.ts`, `app/api/resume/evaluate/route.ts`.  
**Where I need to go:** Google AI Studio -> https://aistudio.google.com/app/apikey  
**Prerequisites:** Google Cloud account with billing enabled for production quotas.  

**Exact steps:**
1. Open Google AI Studio (https://aistudio.google.com/app/apikey).
2. Click **Create API key**.
3. Select your production Google Cloud project (or create a new one).
4. Copy the generated API key (`AIzaSy...`).
5. Ensure billing is attached to the Google Cloud project to avoid the low rate-limits of the free tier (free tier limits requests per minute).

**Exact values required:**
- Variable Name: `GEMINI_API_KEY`
- Value: `AIzaSy...`

**Environment:** Production, Preview, Local development  
**Verification procedure:** Run `curl -X POST "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=[YOUR_KEY]" -H "Content-Type: application/json" -d "{\"contents\":[{\"parts\":[{\"text\":\"Hello\"}]}]}"`  
**Expected result:** JSON response containing generated text candidate.  
**Common mistakes:** Leaving placeholder key `AIzaSy...` in `.env.local`, which `verify-env.js` halts upon build.  
**Status:** UNVERIFIED — API key required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-010 (P1 — Essential for Core Functionality)
**Task name:** Configure Google OAuth Credentials for Gmail & Calendar Sync  
**Priority:** P1  
**Why this is needed:** Students synchronize interview invite emails and placement schedules from Gmail and Google Calendar into the Placement Tracker.  
**Evidence from project:** `app/api/auth/google/url/route.ts#L15`, `app/api/auth/google/callback/route.ts#L29-L30`.  
**Where I need to go:** Google Cloud Console -> https://console.cloud.google.com/apis/credentials  
**Prerequisites:** Google Cloud project.  

**Exact steps:**
1. Open Google Cloud Console -> **APIs & Services** -> **Credentials**.
2. Click **Create Credentials** -> **OAuth client ID**.
3. Application type: **Web application**.
4. Name: `BuggedBrain Placement OS`.
5. Under **Authorized JavaScript origins**, add:
   - `http://localhost:3000`
   - `https://buggedbrain.vercel.app` (and your custom domain)
6. Under **Authorized redirect URIs**, add:
   - `http://localhost:3000/api/auth/google/callback`
   - `https://buggedbrain.vercel.app/api/auth/google/callback` (and your custom domain)
7. Click **Create**.
8. Copy the **Client ID** and **Client Secret**.
9. In Google Cloud Console -> **Enabled APIs & Services**, enable:
   - **Gmail API**
   - **Google Calendar API**

**Exact values required:**
- `GOOGLE_CLIENT_ID`: `[your-client-id].apps.googleusercontent.com`
- `GOOGLE_CLIENT_SECRET`: `GOCSPX-...`
- *(Important: Do NOT name these `GMAIL_CLIENT_ID` in your production environment as backend routes specifically check `GOOGLE_CLIENT_ID`)*.

**Environment:** Production, Staging, Local  
**Verification procedure:** In the app, navigate to `/dashboard?tab=placement-tracker`, click **Sync Gmail**, log in with Google, and accept permissions.  
**Expected result:** Redirects back to dashboard with interviews synchronized; no `gmail_sync_error`.  
**Common mistakes:** Omitting `/api/auth/google/callback` from Authorized Redirect URIs in Google Console, resulting in `redirect_uri_mismatch (400)`.  
**Status:** UNVERIFIED — Google Cloud configuration required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-011 (P1 — Essential for Core Functionality)
**Task name:** Configure Judge0 Code Execution API (Assessments & Coding Platform)  
**Priority:** P1  
**Why this is needed:** Executes student code submissions in real-time across 9 programming languages during technical assessments and coding challenges.  
**Evidence from project:** `lib/compiler/ExecutionProvider.ts#L43-L44`.  
**Where I need to go:** RapidAPI Judge0 CE -> https://rapidapi.com/hermanzdosilovic/api/judge0-ce or Self-Hosted Judge0 instance.  
**Prerequisites:** RapidAPI account or self-hosted Judge0 instance URL.  

**Exact steps:**
1. Navigate to RapidAPI Judge0 CE (or set up a self-hosted instance on Docker).
2. Subscribe to the Judge0 CE API plan.
3. Copy your RapidAPI Key (`JUDGE0_API_KEY`) and API Endpoint URL (`JUDGE0_API_URL`).
4. Enter the variables into your Vercel Production Environment.

**Exact values required:**
- `JUDGE0_API_URL`: `https://judge0-ce.p.rapidapi.com` (or self-hosted endpoint)
- `JUDGE0_API_KEY`: Your RapidAPI secret key.

**Environment:** Production, Staging  
**Verification procedure:** Open an assessment with a coding challenge, run sample code (e.g. `print("Hello World")`), and observe execution output.  
**Expected result:** Output displays `Hello World`, status: `Accepted`, with execution time and memory recorded.  
**Common mistakes:** Leaving keys blank causes the system to fall back to simulated local execution, which cannot safely run student untrusted binaries in serverless.  
**Status:** UNVERIFIED — Judge0 API key required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-012 (P2 — Required for Launch Reliability)
**Task name:** Provision Groq & OpenRouter API Keys for Copilot Fallbacks  
**Priority:** P2  
**Why this is needed:** Used as fast secondary inference engines for AI Career Copilot and LinkedIn post optimization when Gemini is rate-limited.  
**Evidence from project:** `lib/ai/groq.ts`, `lib/ai/openrouter.ts`, `app/api/copilot/chat/route.ts`.  
**Where I need to go:** 
- Groq Console -> https://console.groq.com/keys
- OpenRouter -> https://openrouter.ai/keys  
**Prerequisites:** Groq and OpenRouter accounts.  

**Exact steps:**
1. Log in to Groq Console -> **API Keys** -> **Create API Key**. Copy key (`gsk_...`).
2. Log in to OpenRouter -> **Keys** -> **Create Key**. Copy key (`sk-or-v1-...`).
3. Add `GROQ_API_KEY` and `OPENROUTER_API_KEY` to Vercel environment variables.

**Exact values required:**
- `GROQ_API_KEY`: `gsk_...`
- `OPENROUTER_API_KEY`: `sk-or-v1-...`

**Environment:** Production, Staging  
**Verification procedure:** In the dashboard, open Career Copilot, ask a question, and verify rapid response streaming.  
**Status:** UNVERIFIED — API keys required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-013 (P2 — Required for Launch Reliability)
**Task name:** Configure Sentry Observability & Error Monitoring  
**Priority:** P2  
**Why this is needed:** Captures live frontend and server-side runtime exceptions, crashes, and performance traces for rapid incident triage.  
**Evidence from project:** `sentry.client.config.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`.  
**Where I need to go:** Sentry Dashboard -> https://sentry.io  
**Prerequisites:** Sentry account.  

**Exact steps:**
1. Log in to Sentry and click **Create Project**.
2. Select **Next.js**. Name the project `buggedbrain`.
3. Copy the **Client Keys (DSN)**: `https://[key]@[org].ingest.sentry.io/[project-id]`.
4. In Vercel Environment Variables, add:
   - `NEXT_PUBLIC_SENTRY_DSN`: Your Sentry DSN URL.

**Exact values required:**
- `NEXT_PUBLIC_SENTRY_DSN`: `https://[key]@[org].ingest.sentry.io/[project-id]`

**Environment:** Production, Staging  
**Verification procedure:** Deploy and visit an unhandled test route or trigger a client error, then check Sentry Issues dashboard.  
**Expected result:** The error appears with full sourcemap stack trace in Sentry.  
**Status:** UNVERIFIED — Sentry DSN required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-014 (P2 — Required for Launch Reliability)
**Task name:** Configure Microsoft Outlook OAuth (Optional Calendar Integration)  
**Priority:** P2  
**Why this is needed:** Allows students using Microsoft 365 or Outlook to synchronize interview calendars into BuggedBrain.  
**Evidence from project:** `app/api/auth/outlook/url/route.ts`, `app/api/auth/outlook/callback/route.ts`, `lib/calendar-sync.ts`.  
**Where I need to go:** Microsoft Entra Admin Center (Azure Portal) -> https://entra.microsoft.com  
**Prerequisites:** Microsoft account / Azure subscription.  

**Exact steps:**
1. Open Entra Admin Center -> **App registrations** -> **New registration**.
2. Name: `BuggedBrain Calendar Sync`.
3. Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**.
4. Redirect URI: Web -> `https://buggedbrain.vercel.app/api/auth/outlook/callback`.
5. Click **Register**.
6. Copy the **Application (client) ID** (`OUTLOOK_CLIENT_ID`).
7. Navigate to **Certificates & secrets** -> **New client secret** -> Copy secret value (`OUTLOOK_CLIENT_SECRET`).

**Exact values required:**
- `OUTLOOK_CLIENT_ID`: UUID string.
- `OUTLOOK_CLIENT_SECRET`: Secret string.

**Environment:** Production, Staging  
**Verification procedure:** Connect Outlook calendar from Placement Tracker and verify success.  
**Status:** UNVERIFIED — Azure configuration required.  
**Completion checkbox:** [ ] Completed and tested.

---

### Task ID: MANUAL-015 (P3 — Optional Enhancement)
**Task name:** Provision GitHub Token for Portfolio Sync Rate Limits  
**Priority:** P3  
**Why this is needed:** Elevates GitHub public API rate limits from 60 to 5,000 requests/hr when generating student project portfolios from GitHub profiles.  
**Evidence from project:** `app/api/portfolio/github/route.ts#L22`.  
**Where I need to go:** GitHub -> **Settings** -> **Developer Settings** -> **Personal Access Tokens**.  
**Prerequisites:** GitHub account.  

**Exact steps:**
1. Open GitHub Settings -> **Developer Settings** -> **Personal Access Tokens (Tokens classic)**.
2. Generate token with `public_repo` read access.
3. Set `GITHUB_TOKEN` in your environment.

**Exact values required:**
- `GITHUB_TOKEN`: `ghp_...`

**Environment:** Production, Staging, Local  
**Verification procedure:** Call `/api/portfolio/github?username=octocat` and inspect rate limit headers.  
**Status:** UNVERIFIED — Optional.  
**Completion checkbox:** [ ] Completed and tested.

---

## 3. Master Environment Variable Register

Below is the exhaustive register of every variable referenced across the BuggedBrain repository, deployment pipelines, and build scripts:

| Variable | Purpose | Required? | Secret? | Used By | Needed In | Where to Obtain | Verification |
|---|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_APP_ENV` | Identifies active tenant (`dev`, `stage`, `prod`) | **Yes** | Public | `lib/tenant.ts`, `scripts/verify-env.js`, adapters | All | Set to `prod` in production, `stage` in staging, `dev` in local | Logs show `[PROD TENANT - Live Production]` on startup |
| `APP_ENV` | Node runtime tenant identifier | **Yes** | Server | `lib/tenant.ts`, `scripts/verify-env.js` | All | Set matching `NEXT_PUBLIC_APP_ENV` | Matches `process.env.APP_ENV` |
| `NEXT_PUBLIC_APP_URL` | Canonical origin for callbacks and redirects | **Yes** | Public | OAuth callbacks, Stripe URLs, SEO | All | Your Vercel domain (`https://buggedbrain.vercel.app`) or custom domain | Browser redirects return to this host |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project API host | **Yes** | Public | `lib/supabase/client.ts`, `proxy.ts`, `auth.ts` | All | Supabase Dashboard -> Project Settings -> API | `curl -I [URL]/rest/v1/` returns 200/401 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon public API token | **Yes** | Public | Client browser Supabase client | All | Supabase Dashboard -> Project Settings -> API | Authenticates public queries against RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Superuser Supabase client key | **Yes** | **SECRET** | `app/api/auth/delete-account/route.ts`, `rag.ts` | Server Only | Supabase Dashboard -> Project Settings -> API -> `service_role` | Can delete test user or perform elevated RPC |
| `DATABASE_URL` | Direct PostgreSQL connection string | Optional (CLI) | **SECRET** | Database migrations & CLI scripts | Local / CI | Supabase Dashboard -> Database -> Connection string | `psql [DATABASE_URL]` connects to database |
| `UPSTASH_REDIS_REST_URL` | Upstash Redis REST endpoint | **Yes** | Server | `lib/redis.ts`, `lib/rate-limit.ts`, `lib/ai/router.ts` | Prod, Stage | Upstash Console -> Database -> REST API | `curl [URL]/ping` with token returns `PONG` |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis REST authorization token | **Yes** | **SECRET** | `lib/redis.ts`, `lib/rate-limit.ts` | Prod, Stage | Upstash Console -> Database -> REST API | Authenticates Redis REST queries |
| `GEMINI_API_KEY` | Google Gemini AI inference key | **Yes** | **SECRET** | `lib/ai/gemini.ts`, `router.ts`, resume routes | All | Google AI Studio -> API Keys | `curl` against Gemini API returns generated text |
| `CRON_SECRET` | Bearer token authenticating scheduled cron tasks | **Yes** (Prod) | **SECRET** | `app/api/cron/reset-usage`, `missions/reset` | Prod, Stage | Generate via `openssl rand -hex 32` | Calling cron route without token returns 401 |
| `STRIPE_SECRET_KEY` | Stripe live/test API secret key | **Yes** (if Stripe) | **SECRET** | `lib/services/payments/stripeAdapter.ts` | Prod (`sk_live`), Stage (`sk_test`) | Stripe Dashboard -> Developers -> API keys | Calling `/api/subscriptions/checkout` creates session |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signature signing secret | **Yes** (if Stripe) | **SECRET** | `app/api/subscriptions/webhook/route.ts` | Prod, Stage | Stripe Dashboard -> Developers -> Webhooks -> Signing secret | Webhook verification succeeds with authentic signature |
| `RAZORPAY_KEY_ID` | Razorpay Key ID | **Yes** (if Razorpay) | Public | `lib/services/payments/razorpayAdapter.ts` | Prod (`rzp_live`), Stage (`rzp_test`) | Razorpay Dashboard -> Settings -> API Keys | Razorpay checkout modal opens |
| `RAZORPAY_KEY_SECRET` | Razorpay Key Secret | **Yes** (if Razorpay) | **SECRET** | `lib/services/payments/razorpayAdapter.ts` | Prod, Stage | Razorpay Dashboard -> Settings -> API Keys | Creates order via Razorpay API |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook signature secret | **Yes** (if Razorpay) | **SECRET** | `app/api/subscriptions/webhook/route.ts` | Prod, Stage | Razorpay Dashboard -> Settings -> Webhooks | Validates `x-razorpay-signature` |
| `GOOGLE_CLIENT_ID` | Google OAuth Client ID for Gmail & Calendar | Recommended | Public | `app/api/auth/google/url`, `google/callback` | Prod, Stage, Dev | Google Cloud Console -> APIs & Credentials | Redirects to Google consent screen |
| `GOOGLE_CLIENT_SECRET` | Google OAuth Client Secret | Recommended | **SECRET** | `app/api/auth/google/callback`, `calendar-sync.ts` | Prod, Stage, Dev | Google Cloud Console -> APIs & Credentials | Exchanges auth code for access token |
| `OUTLOOK_CLIENT_ID` | Microsoft Entra App ID for Outlook Sync | Optional | Public | `app/api/auth/outlook/url`, `outlook/callback` | Prod, Stage | Microsoft Entra ID -> App registrations | Opens Microsoft login modal |
| `OUTLOOK_CLIENT_SECRET` | Microsoft Entra App Secret | Optional | **SECRET** | `app/api/auth/outlook/callback`, `calendar-sync.ts` | Prod, Stage | Microsoft Entra ID -> Certificates & secrets | Exchanges Microsoft auth code |
| `JUDGE0_API_URL` | Judge0 code execution host | Recommended | Public | `lib/compiler/ExecutionProvider.ts` | Prod, Stage | RapidAPI or self-hosted Judge0 instance | Remote code execution compiles student code |
| `JUDGE0_API_KEY` | Judge0 authorization API key | Recommended | **SECRET** | `lib/compiler/ExecutionProvider.ts` | Prod, Stage | RapidAPI account | Authenticates Judge0 submissions |
| `GROQ_API_KEY` | Groq Llama inference API key | Recommended | **SECRET** | `lib/ai/groq.ts`, `app/api/copilot/chat` | Prod, Stage | Groq Console -> API Keys | Fast copilot chat generation |
| `OPENROUTER_API_KEY` | OpenRouter multi-model API key | Recommended | **SECRET** | `lib/ai/openrouter.ts`, `app/api/copilot/chat` | Prod, Stage | OpenRouter -> Keys | Generates completions via Claude/DeepSeek |
| `GITHUB_TOKEN` | GitHub Personal Access Token | Optional | **SECRET** | `app/api/portfolio/github/route.ts` | All | GitHub -> Developer settings -> Personal tokens | Eliminates 60 req/hr rate limit on portfolio fetch |
| `NEXT_PUBLIC_SENTRY_DSN` | Sentry error monitoring DSN | Recommended | Public | `sentry.*.config.ts` | Prod, Stage | Sentry Dashboard -> Project Settings -> Client Keys | Live client and server errors report to Sentry |
| `PORT` | Local development server port | Optional | Public | `components/ProjectOS.tsx` | Local | Default: `3000` | Local server port binding |

### Discrepancies & Unused Variables in Example Files
1. **`NEXTAUTH_SECRET` & `NEXTAUTH_URL`**: Found in `.env.example` and `verify-env.js`, but BuggedBrain exclusively uses Supabase Auth (`@supabase/ssr`). `next-auth` is not installed. **Status: Legacy / Unused**.
2. **`GMAIL_CLIENT_ID` / `GMAIL_CLIENT_SECRET`**: Listed in `.env.example`, but application code explicitly queries `process.env.GOOGLE_CLIENT_ID` and `process.env.GOOGLE_CLIENT_SECRET`. **Must be configured as `GOOGLE_CLIENT_ID`**.
3. **`LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET`**: Listed in `.env.example`, but LinkedIn integration in BuggedBrain is performed via heuristic URL scoring and browser extension scraping. No server-side LinkedIn OAuth exchange exists. **Status: Unused**.
4. **`WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_API_TOKEN`**: Listed in `.env.example`, but WhatsApp integration uses direct `wa.me` sharing links and community invite URLs. **Status: Unused**.

---

## 4. Payment Gateway Go-Live Guide

BuggedBrain implements a multi-provider payment architecture supporting both **Stripe** (International credit cards) and **Razorpay** (India UPI, Netbanking, Cards).

### 4.1 Stripe Go-Live Walkthrough
1. **Account Status**: Ensure your Stripe account has submitted corporate/tax verification and is switched from "Test mode" to "Live mode".
2. **Dynamic Products**: BuggedBrain dynamically constructs checkout sessions using `line_items[0][price_data]` in `stripeAdapter.ts`. You do not need to create manual recurring price IDs in Stripe; the platform computes line items matching `subscription_plans` ($9.99 for Starter, $29.99 for Pro, $79.99 for Ultimate).
3. **Webhook Registration**:
   - Destination URL: `https://<YOUR-PRODUCTION-DOMAIN>/api/subscriptions/webhook`
   - Description: `BuggedBrain Production Webhook`
   - Select the 3 required events:
     1. `checkout.session.completed` -> Triggers `renewSubscription()` and upgrades user.
     2. `invoice.payment_succeeded` -> Triggers subscription renewal on recurrent billing.
     3. `customer.subscription.deleted` -> Automatically downgrades user to `free` plan upon cancellation.
4. **Environment Variables**:
   - Copy live Secret Key to `STRIPE_SECRET_KEY` (`sk_live_...`).
   - Copy webhook Signing Secret to `STRIPE_WEBHOOK_SECRET` (`whsec_...`).

### 4.2 Razorpay Go-Live Walkthrough
1. **Account Status**: Complete Razorpay Business KYC and activate live payments.
2. **Currency Handling**: `razorpayAdapter.ts` converts USD amounts to INR paise automatically (e.g. $9.99 -> approx ₹799) when creating orders via `https://api.razorpay.com/v1/orders`.
3. **Webhook Registration**:
   - Destination URL: `https://<YOUR-PRODUCTION-DOMAIN>/api/subscriptions/webhook`
   - Secret: Enter a strong random secret and copy it into `RAZORPAY_WEBHOOK_SECRET`.
   - Select the 4 required events:
     1. `payment.captured` -> Upgrades student subscription.
     2. `order.paid` -> Reconciles order payment.
     3. `subscription.cancelled` -> Downgrades student to `free`.
     4. `refund.created` -> Reverts subscription upon admin refund.
4. **Environment Variables**:
   - Copy live Key ID to `RAZORPAY_KEY_ID` (`rzp_live_...`).
   - Copy live Key Secret to `RAZORPAY_KEY_SECRET`.
   - Copy webhook secret to `RAZORPAY_WEBHOOK_SECRET`.

### 4.3 Payment Verification & Safety Tests
- **Sandbox Fallback Protection**: In `stripeAdapter.ts` and `razorpayAdapter.ts`, the sandbox auto-approval fallback is strictly disabled whenever `NODE_ENV === 'production'` or `NEXT_PUBLIC_APP_ENV === 'prod'`. Missing keys in production will throw an error rather than granting free access.
- **Webhook Forgery Rejection**: If an attacker attempts to send forged payloads without a valid `stripe-signature` or `x-razorpay-signature`, `webhookVerification.ts` immediately returns HTTP 400.
- **Idempotency**: Subscriptions use `upsert` on `user_id` in `subscriptions` table. Duplicate webhook deliveries will safely update existing records without creating duplicate entitlements.

---

## 5. Supabase & Database Setup Guide

### 5.1 Migration Execution Plan
Do **NOT** drop tables or re-seed existing data. Execute migrations incrementally:
1. If using the Supabase CLI:
   ```bash
   supabase link --project-ref [YOUR-PROJECT-REF]
   supabase db push
   ```
2. If using the Supabase Web SQL Editor:
   - Verify if `subscription_plans` exists:
     ```sql
     SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'subscription_plans';
     ```
   - Run any unapplied migrations from `supabase/migrations/` in numerical sequence:
     - `011_rls_data_isolation.sql`
     - `012_production_subscriptions.sql`
     - `013_user_roles_security.sql`
     - `014_secure_user_isolation.sql`
     - `016_assessment_os_phase2.sql`
     - `020_batch1_authorization_hardening.sql` (Security search_path & admin role enforcement)
     - `021_batch3_assessment_integrity.sql` (Answer key RLS masking & student views)
     - `022_batch4_api_defense_in_depth.sql` (Developer API key SHA-256 hashing)

### 5.2 Storage Bucket Configuration
- Bucket: `recruiter-verifications` (Private, max 5MB, MIME: `image/jpeg`, `image/png`, `application/pdf`).
- Verify via SQL:
  ```sql
  SELECT id, name, public, file_size_limit FROM storage.buckets WHERE id = 'recruiter-verifications';
  ```

### 5.3 Initial Super Administrator Provisioning
Execute in Supabase SQL editor after your initial signup:
```sql
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'super_admin'
FROM auth.users
WHERE email = 'your-admin-email@yourdomain.com'
ON CONFLICT (user_id) DO UPDATE SET role = 'super_admin';
```

---

## 6. Vercel & Domain Deployment Guide

### 6.1 Project Configuration
1. Connect your GitHub repository to Vercel.
2. Framework Preset: **Next.js**.
3. Root Directory: `./`.
4. Build Command: `npm run build` (runs `verify-env.js` prebuild checks).
5. Output Directory: `.next`.
6. Node.js Version: **20.x**.

### 6.2 Domain & DNS Setup
1. In Vercel Project Settings -> **Domains**:
   - Add your apex domain: `yourdomain.com`.
   - Add your `www` subdomain: `www.yourdomain.com`.
2. At your DNS provider (e.g. Cloudflare, Namecheap, GoDaddy):
   - **A Record**: `@` -> `76.76.21.21`
   - **CNAME Record**: `www` -> `cname.vercel-dns.com`
3. Wait for Vercel to issue the SSL certificate (automatic Let's Encrypt).

### 6.3 Cron Scheduling (`vercel.json`)
`vercel.json` is configured in the repository root with the following scheduled jobs:
```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "crons": [
    {
      "path": "/api/cron/reset-usage",
      "schedule": "5 0 * * *"
    },
    {
      "path": "/api/missions/reset?type=daily",
      "schedule": "0 0 * * *"
    },
    {
      "path": "/api/missions/reset?type=weekly",
      "schedule": "0 0 * * 1"
    }
  ]
}
```
*Note: Vercel Cron automatically attaches an internal authorization header for cron jobs. For external triggers, pass `Authorization: Bearer <CRON_SECRET>`.*

---

## 7. Feature-to-Dependency Readiness Matrix

| Feature | External Dependencies | Required Manual Setup | Current Status | How to Test | What Fails if Missing |
|---|---|---|---|---|---|
| **Student Auth & Signup** | Supabase Auth | Set Site URL & Redirect URLs in Supabase | **CODE-VERIFIED** (Awaiting Dashboard Config) | Sign up new user at `/login` | Email confirmations & OAuth redirects 404 |
| **Admin Dashboard & RBAC** | Supabase PostgreSQL | Insert super_admin role into `user_roles` | **CODE-VERIFIED** (Awaiting Seeding) | Log in as admin, visit `/admin` | HTTP 403 Forbidden |
| **Resume ATS Analyzer** | Gemini API, In-memory parser | Set `GEMINI_API_KEY` | **CODE-VERIFIED** (Awaiting Key) | Upload PDF resume in `/dashboard` | Returns error: "API Key is missing" |
| **AI Copilot & Chat** | Groq / OpenRouter / Gemini | Set `GROQ_API_KEY` or `GEMINI_API_KEY` | **CODE-VERIFIED** (Awaiting Key) | Send prompt in Career Copilot | Falls back to rule-based offline simulation |
| **Assessments & Coding Platform** | Judge0 API | Set `JUDGE0_API_URL` & `JUDGE0_API_KEY` | **CODE-VERIFIED** (Awaiting Key) | Submit code in assessment | Falls back to local execution simulation |
| **Stripe Checkout & Pro Upgrades** | Stripe API & Webhooks | Set `STRIPE_SECRET_KEY` & register webhook | **CODE-VERIFIED** (Awaiting Key/Webhook) | Purchase Pro plan with card | Checkout fails; webhook fails to upgrade user |
| **Razorpay Payments (India/UPI)** | Razorpay API & Webhooks | Set `RAZORPAY_KEY_ID`, `KEY_SECRET` & webhook | **CODE-VERIFIED** (Awaiting Key/Webhook) | Purchase Starter plan via UPI | Order creation fails; user never upgraded |
| **Gmail Interview Sync** | Google Cloud OAuth | Set `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` | **CODE-VERIFIED** (Awaiting Google App) | Click "Sync Gmail" in Placement Tracker | Fails with 500: Client ID not configured |
| **Outlook Interview Sync** | Microsoft Entra ID | Set `OUTLOOK_CLIENT_ID` & `OUTLOOK_CLIENT_SECRET` | **CODE-VERIFIED** (Awaiting Entra App) | Click "Sync Outlook" in Placement Tracker | OAuth modal fails to open |
| **Recruiter Document Verification** | Supabase Storage | Ensure `recruiter-verifications` bucket exists | **CODE-VERIFIED** (Awaiting Bucket Check) | Upload ID card in Recruiter verification | Upload errors out: bucket not found |
| **Usage Limits & Quota Resets** | Vercel Cron / Scheduler | Set `CRON_SECRET` & schedule `/api/cron/reset-usage` | **CODE-VERIFIED** (Awaiting Scheduler) | Invoke endpoint with Bearer token | Free limits never reset at month start |
| **Gamification Missions** | Vercel Cron / Scheduler | Schedule `/api/missions/reset` | **CODE-VERIFIED** (Awaiting Scheduler) | Invoke daily reset with Bearer token | Daily and weekly missions never refresh |
| **Error Observability** | Sentry | Set `NEXT_PUBLIC_SENTRY_DSN` | **CODE-VERIFIED** (Awaiting DSN) | Trigger test error | Errors not reported to Sentry dashboard |

---

## 8. Final End-to-End Go-Live Verification Checklist

Follow this checklist once all dashboard settings and environment variables have been entered into Vercel:

- [ ] **1. Production Environment Audit**: Run `npm run verify:tenant -- --tenant=prod` on your deployment machine. It must exit with code 0 without detecting placeholder keys.
- [ ] **2. Auth Flow Verification**:
  - Sign up a test student account (`student.test@yourdomain.com`).
  - Verify email confirmation link redirects cleanly to `/auth/verified` and enters `/dashboard`.
- [ ] **3. Student Multi-Tenant Isolation**:
  - Open an Incognito window and sign up a second student account (`student2.test@yourdomain.com`).
  - Verify that Student 2 cannot view Student 1's saved resumes, job applications, or notes in `/dashboard`.
- [ ] **4. Resume ATS Evaluation**:
  - Upload a real `.pdf` resume in the ATS Resume Analyzer.
  - Verify ATS score (0-100), weak verb highlights, and AI recommendations are returned.
- [ ] **5. Assessment Integrity**:
  - Start an assessment as a student.
  - Open Chrome DevTools Network tab.
  - Verify that question JSON does NOT include `is_correct` or `correct_answer_text`.
- [ ] **6. Payment Flow (Test Mode First)**:
  - Select Pro plan ($29.99/mo).
  - Complete checkout using Stripe test card (`4242...`) or Razorpay test UPI.
  - Confirm instant redirection to `/dashboard/subscription?status=success`.
  - Check database: `subscriptions` row must show `subscription_plan = 'pro'` and `status = 'active'`.
- [ ] **7. Webhook Security Assertion**:
  - Send an unauthenticated POST request to `https://<your-domain>/api/subscriptions/webhook` with arbitrary JSON.
  - Assert that response returns HTTP 400 (`No signature header detected` or `Invalid signature`).
- [ ] **8. Cron Security Assertion**:
  - Send a GET request to `https://<your-domain>/api/cron/reset-usage` without an Authorization header.
  - Assert that response returns HTTP 401 Unauthorized.
  - Send request with `Authorization: Bearer [YOUR_CRON_SECRET]`.
  - Assert that response returns HTTP 200 OK.
- [ ] **9. Admin Access Guard**:
  - Visit `/admin` with standard student session -> Assert HTTP 403 Forbidden.
  - Log in with provisioned `super_admin` account -> Assert administrative dashboard loads completely.
- [ ] **10. Security Headers Verification**:
  - Run `curl -I https://<your-domain>/` and verify the presence of:
    - `x-frame-options: DENY`
    - `x-content-type-options: nosniff`
    - `referrer-policy: strict-origin-when-cross-origin`
    - `permissions-policy: camera=(), microphone=(), geolocation=(), browsing-topics=()`
    - `strict-transport-security: max-age=63072000; includeSubDomains; preload`
