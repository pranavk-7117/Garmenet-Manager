# Garment Manager — Cloud Garment Shop Management

A full-stack, cloud-based garment shop management web application built with **Next.js (App Router + TypeScript)**, **Tailwind CSS**, and **Supabase (PostgreSQL + Auth + RLS)**. Designed for Indian garment retailers and wholesalers.

## Features

- **Dashboard**: Real-time sales, purchases, receivables, payables, stock valuation, expenses, low-stock alerts, and monthly performance chart with Today / Yesterday / Week / Month / Indian Financial Year / Custom filters.
- **Sales & Billing**: Multi-item retail & wholesale invoices, automatic sequential numbering, GST (inclusive/exclusive) or non-GST mode, partial/credit payments, A4 & thermal printing, WhatsApp invoice sharing, invoice duplication, and atomic cancellation/stock reversal.
- **Purchases**: Multi-item supplier purchase bills with transport/other charges, automatic stock addition, and weighted-average cost updates.
- **Inventory**: Product & size/colour variant tracking, SKU/barcode/article search, low-stock alerts, manual stock adjustments with audit reasons, stock movement history, and Excel export.
- **Customers & Suppliers**: Individual party profiles with complete debit/credit ledgers, opening balances, printable statements, and quick payment collection.
- **Payments & Dues**: Separate Receivables, Payables, and Payment History with automatic FIFO invoice allocation.
- **Expenses**: Daily, monthly, and FY expense tracking across garment shop categories.
- **Reports**: COGS-based Profit & Loss, GST Summary, Best-Selling Garments, Slow-Moving Inventory, Cash Book, and Excel export.
- **Data Migration**: Built-in Excel/CSV import wizard in **Settings** for migrating products, customers, suppliers, and opening balances.
- **Security**: PostgreSQL Row Level Security (RLS) with business-level isolation, role-based access (`owner`, `employee`, `accountant`), and atomic PL/pgSQL RPC transactions.

## Local Development Setup

### 1. Prerequisites
- Node.js 20+
- A [Supabase](https://supabase.com) project

### 2. Database Setup
Run the SQL migration files in `supabase/migrations/` in order inside your Supabase SQL Editor (or via Supabase CLI):
1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_rls_and_helpers.sql`
3. `supabase/migrations/003_rpc_transactions.sql`
4. `supabase/migrations/004_returns_and_cancellations.sql`

### 3. Environment Variables
Copy `.env.example` to `.env.local` and fill in your Supabase credentials:
```bash
cp .env.example .env.local
```

### 4. Install & Run
```bash
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000), sign up as a shop owner, and complete the 1-minute shop onboarding wizard.

### 5. Run Automated Tests
```bash
npm test
```

## Vercel Deployment
1. Push this repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com).
3. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `NEXT_PUBLIC_APP_URL` in Vercel Project Settings → Environment Variables.
4. Deploy!
