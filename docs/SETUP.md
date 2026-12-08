# Setup: Supabase, Google sign-in, email, Vercel

Everything here is free. Do the steps in order. Each key goes into `.env.local` (for your computer) **and** into Vercel (for the live site). See `.env.example` for the full list.

## 1. Supabase (database + photo storage)

1. Go to https://supabase.com → **New project**. Pick a name (`pawsaathi`), a strong database password, region **Mumbai (ap-south-1)**. Free plan.
2. When it's ready: **SQL Editor → New query** → paste all of [`supabase/schema.sql`](../supabase/schema.sql) → **Run**. You should see "Success". This creates the tables (`orgs`, `incidents`, `org_accounts`, `blacklist`, `legal_cases`, `audit_log`, `email_codes`, `settings`) and the `photos` storage bucket.
3. **Project Settings → API** (or **API Keys**). Copy:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` / publishable key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` / secret key → `SUPABASE_SERVICE_ROLE_KEY` (**server only, never share or commit**)
4. Restart the app. The first request seeds the demo organisations and cases into Supabase. Open **Table Editor** to see them.

Security: every table has Row Level Security switched on with no policies, so the browser key can't read anything. Only the server (service-role key) can. Access codes are never stored readable: `org_accounts.data.codeHash` is a one-way hash, and `codeSealed` can only be opened with your master admin password.

## 2. Google sign-in (through Supabase Auth)

1. https://console.cloud.google.com → create a project → **APIs & Services → OAuth consent screen**: External, app name "PawSaathi", your email. Save.
2. **Credentials → Create credentials → OAuth client ID** → Web application.
   - Authorised redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback` (Supabase shows this exact URL in step 3).
   - Copy the **Client ID** and **Client secret**.
3. Supabase → **Authentication → Sign In / Providers → Google** → enable, paste Client ID and secret → Save.
4. Supabase → **Authentication → URL Configuration**:
   - Site URL: `http://localhost:3000` for now (change to your Vercel URL later).
   - Redirect URLs: add `http://localhost:3000/auth/callback` and later `https://<your-app>.vercel.app/auth/callback`.

## 3. Admin and sessions

- `ADMIN_EMAILS` = your Google email (comma-separate several). Signing in with it opens the **Admin panel**.
- `SESSION_SECRET` = 32+ random characters (a different one for Vercel).
- First time in the Admin panel: **Settings → Master admin password**. Set it before organisations register, so their codes can be revealed later. It can't be recovered, only changed while you know it.

## 4. Email (free with Gmail)

1. Use a Gmail account for the app. Turn on **2-Step Verification** (Google Account → Security).
2. **Security → App passwords** → create one called "PawSaathi" → copy the 16 characters.
3. Set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=<that gmail>`, `SMTP_PASS=<app password>`.
   Limit: about 500 emails a day. Without these, emails are only printed in the server log.

## 5. AI

- `ANTHROPIC_API_KEY`: Claude is the main AI (photo + text analysis, the coordinator copilot, organisation checks). `AI_MODEL` defaults to `claude-sonnet-5-5` to make your credit last; set `claude-opus-5-5` for the strongest photo reading.
- `GEMINI_API_KEY` (free at https://aistudio.google.com/apikey): used automatically when a Claude call fails.
- With neither, a labelled keyword "demo analyser" runs so reports still work.

## 6. GitHub → Vercel

1. Push the repo to GitHub (`.env.local` and `data/` are git-ignored, so keys and local data stay on your computer).
2. https://vercel.com → **Add New → Project** → import the repo. Root directory: `pawsaathi` if the repo contains the parent folder, otherwise leave it.
3. **Environment Variables**: add every key from `.env.local`, with `APP_URL=https://<your-app>.vercel.app` and a new `SESSION_SECRET`. Don't set `ALLOW_DEV_LOGIN`.
4. Deploy. Then add the Vercel URL to Supabase (step 2.4) and open `/admin` with your Google account.

On Vercel the app **requires** Supabase: the local `data/db.json` file can't be written there.
