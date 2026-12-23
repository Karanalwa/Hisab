# Hisab — Cloud POS & GST Invoicing (multi-tenant)

**Hisab** is a multi-tenant cloud point-of-sale and GST invoicing app for shops — a full rewrite of the original single-file Alwa Sales POS as a **Next.js 15** app backed by **Supabase** (Postgres + Auth + Storage) and deployable to **Vercel**. Every shop signs up, gets its own isolated data, and nothing is hardcoded — shop name, GSTIN, state, logo, UPI, invoice numbering and all records live in the database.

## Features

- Multi-tenant: each shop signs up and only ever sees its own data (enforced by Postgres Row Level Security).
- Email/password auth (Supabase Auth), including forgot-password reset by email.
- Dashboard, Billing/POS, Invoices, Dues & Payments, Products & Stock, Stock In (purchases), Stock Adjustments, Customers, Expenses, Cash Register, Credit Notes (sales returns), Reports, Settings.
- Correct Indian GST: CGST/SGST for in-state, IGST for inter-state, no-tax bills, round-off, amount-in-words.
- Money and stock rules enforced in the database, not just the UI: invoice totals are recomputed from the items, stock can never go negative or be oversold, payments are capped at the amount actually due (after credit notes), and credit-note refunds are computed server-side from the original bill.
- Atomic invoice/credit-note numbering + stock movement (Postgres functions — no race conditions across devices).
- Printable / Save-as-PDF tax invoice with logo, UPI QR and signature; shareable no-login invoice link that shows only whitelisted fields (never the customer's phone/GSTIN/address or payment history).
- Logo, UPI QR and signature uploads stored in Supabase Storage (public read; each shop can only write inside its own folder; 2 MB, PNG/JPEG/WebP only).

## Tech stack

Next.js 15 (App Router, Server Actions) · React 19 · TypeScript · Supabase · Vercel.

---

## Setup — fresh install (about 15 minutes)

### 1. Create a Supabase project
1. Go to https://supabase.com → New project (free tier is fine). Pick a region close to you.
2. Wait for it to finish provisioning.

### 2. Create the database
1. In Supabase open **SQL Editor → New query**.
2. Paste the entire contents of `supabase/schema.sql` and click **Run**.
   That single file creates everything: all tables (shops, profiles, products, customers, invoices, purchases, credit notes, cash register, stock adjustments, expenses), the signup trigger, RLS policies, the invoice/payment/credit-note/stock functions, check constraints, and the `shop-assets` storage bucket with its policies.
3. **Do not run any other SQL file** for a fresh install — `schema.sql` already includes every migration.

### 3. Auth settings
- **Authentication → Providers → Email**: leave "Confirm email" **on** for production (turn it off only for quick local testing if you want to log in immediately after signup).
- **Authentication → URL Configuration**: set **Site URL** to your deployed URL (e.g. `https://your-app.vercel.app`), and add these **Redirect URLs** so password-reset emails work:
  - `https://your-app.vercel.app/reset-password`
  - `http://localhost:3000/reset-password` (for local development)
  Without this, the "Forgot password" email link will not bring the user back to the app.

### 4. Get your API keys
Supabase **Project Settings → API**. Copy:
- Project URL → `NEXT_PUBLIC_SUPABASE_URL`
- `anon` `public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`

These are the only two required environment variables. The anon key is safe to expose in the browser — Row Level Security is what protects the data. Never put the `service_role` key in the app or in Vercel env vars for this project; the app does not need it.

Optional: `NEXT_PUBLIC_SITE_URL=https://your-app.vercel.app` — used to build the password-reset link. If unset, the app derives it from the request host.

### 5. Run locally
```bash
cp .env.example .env.local      # then paste your two keys in
npm install
npm run dev                      # http://localhost:3000
```
Sign up with a shop name + state, then start billing.

---

## Updating an existing deployment (database migration)

If your Supabase project already has Hisab data, run the QA-fix migration **once**:

1. Supabase **SQL Editor → New query**.
2. Paste the entire contents of `supabase/migration_qa_fixes.sql` and click **Run**.

Notes:

- It is **idempotent** — running it again is harmless — and it does not delete data. It creates any missing tables/columns, replaces the RLS policies and RPC functions with the fixed versions, locks down the storage bucket, and adds check constraints and unique invoice/credit-note number indexes.
- **Order vs deploying the app:** the updated app works both before and after the migration (it falls back where a new function is missing), and the migration is safe to run at any time. Still, run the migration **before onboarding any other shop**, because it closes the security holes (a user could previously repoint their profile to another shop, and the public invoice link exposed private fields).
- `supabase/run_all_migrations.sql` is equivalent to `migration_qa_fixes.sql` (it folds in every earlier migration too). Run **one** of them, not both — though running both is also harmless.
- **Watch the SQL editor's Messages output.** Check constraints are added `NOT VALID` and then validated; if old rows break a rule (negative stock, a GST rate that is not a slab, an overpaid bill, duplicate credit-note numbers from the old numbering bug), the migration still succeeds and prints a `NOTICE` naming each constraint/index that could not be validated. The rule is enforced for all new and edited rows immediately. Fix or delete those old rows, then re-run the same file to finish validation. Until then, editing a bad row (for example a product with GST 999%) will be rejected until the bad value itself is corrected — that is intentional.
- If a `NOTICE` says the `shop-assets` size/MIME limits could not be set, set them manually: **Storage → shop-assets → Settings** → file size limit **2 MB**, allowed MIME types `image/png`, `image/jpeg`, `image/webp`.

## Deploy to Vercel

1. Push this folder to a GitHub repo.
2. On https://vercel.com → **Add New → Project** → import the repo.
3. In **Environment Variables** add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_SITE_URL` (optional, your production URL)
4. Click **Deploy**.
5. Then set the Supabase Auth Site URL / Redirect URLs to the deployed domain (step 3 above) so password reset works in production.

> Tip: Vercel also has a one-click **Supabase integration** (Project → Integrations) that injects the Supabase env vars for you.

---

## How multi-tenancy works

- Each signup creates a row in `shops` and a `profiles` row linking the auth user to that shop (via the `on_auth_user_created` trigger, which runs as security definer).
- Clients can only **read** their own `profiles` row — there is no client insert/update/delete policy on `profiles`, so nobody can repoint their account at another shop.
- Every data table has a `shop_id`. RLS policies allow a row only when `shop_id = auth_shop_id()`, where `auth_shop_id()` looks up the current user's shop. A user physically cannot read or write another shop's rows, even with a leaked anon key.
- Invoice and credit-note numbers are per-shop and generated inside Postgres functions that lock the shop row, so two simultaneous sales can never collide or reuse a number.
- The public invoice link (`public_invoice(uuid)`) returns a whitelist of fields for one invoice plus the shop's public header, the credit-note total and the amount due — no shop id, customer contact details, or payment history.
- Storage files live under `<shop_id>/…` in the public `shop-assets` bucket; write/update/delete policies require the folder to match the caller's shop.

## Project structure

```
src/
  app/
    login, signup, forgot-password, reset-password   # auth pages
    (app)/                   # authenticated shell (sidebar + topbar)
      dashboard, billing, invoices, dues,
      products, purchases, customers, expenses,
      register, reports, settings
    invoices/[id]/print      # printable invoice (no sidebar)
  actions/                   # server actions (CRUD + RPC calls)
  lib/
    gst.ts                   # GST math, money/date helpers, number-to-words
    supabase/                # browser + server clients, session middleware
    shop.ts, types.ts, states.ts
supabase/
  schema.sql                 # fresh install: run this one file only
  migration_qa_fixes.sql     # existing deployment: run once (idempotent)
  run_all_migrations.sql     # equivalent all-in-one migration (idempotent)
  migration_*.sql            # older individual migrations (already folded in)
  seed_*.sql                 # optional sample data for a test shop
```

## Migrating your old data (optional)

Your previous app stored data in `Alwa-Sales-Data/*.json`. To bring it in: sign up to create your shop, then insert the rows (with your new `shop_id`) via the Supabase SQL editor or a short script using the service-role key. Ask and this can be scripted for you.

## Notes / limits

- Supabase free tier pauses a project after ~7 days of inactivity (auto-resumes on next request). A shop billing daily never triggers this.
- Auth here is one login per shop (owner). Multiple staff logins/roles can be added on top of the existing `profiles.role` column.
- Deleting an invoice restores its stock and deletes its credit notes, and its number is never reused (the sequence keeps a gap), which is the correct behaviour for GST records.

<!-- deployed together: QA fixes + redesign + double-submit guard -->
