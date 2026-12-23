# Supabase Database Setup Guide

DTC Calibration Management System — Dorar Tammam Contracting EST, Riyadh, Saudi Arabia

## 1. Create a Supabase Project
1. Sign in to [Supabase](https://supabase.com/dashboard) and create a new PostgreSQL project.
2. From **Project Settings -> API**, copy:
   - Project URL (`VITE_SUPABASE_URL` and `SUPABASE_URL`)
   - Anon / public key (`VITE_SUPABASE_ANON_KEY` and `SUPABASE_ANON_KEY`)
   - Service role key (`SUPABASE_SERVICE_ROLE_KEY` — **server-side only**, never prefix with `VITE_`)

## 2. Configure Environment Variables
Copy `.env.example` to `.env` (or configure secrets in your hosting platform):
```
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-key>

SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_ANON_KEY=<your-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
```

## 3. Apply Database Migrations
Do **not** create tables from the frontend. Apply the migration file using either:

### Option A: Supabase CLI (Recommended)
```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

### Option B: SQL Editor
Open **SQL Editor** in the Supabase Dashboard and run:
`supabase/migrations/20261222000001_initial_foundation.sql`

## 4. Provision the First Admin User
New self-registered users default to the least-privilege `Customer` role via the `on_auth_user_created` trigger.
After creating your first account via Authentication (or sign-up), promote it to `Admin` in the Supabase SQL Editor:

```sql
UPDATE public.profiles
SET role = 'Admin', full_name = 'System Administrator'
WHERE email = 'admin@yourdomain.com';
```

## 5. Authentication Settings
In **Authentication -> URL Configuration**:
- Set **Site URL** to your application URL (`APP_URL`).
- Add redirect URLs for password reset / magic links if enabled.
- Verify **Email** provider is enabled.
