import Link from "next/link";
import { Database, KeyRound, FileCode2, ArrowLeft } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function SetupPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Database className="h-5 w-5" />
          </div>
          <CardTitle className="text-xl">Connect Supabase to Start Garment Manager</CardTitle>
          <CardDescription>
            Your Supabase environment variables are not configured yet. Follow these 3 quick steps:
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 text-sm text-slate-700">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <FileCode2 className="h-4 w-4 text-blue-600" />
              1. Run Database Migrations in Supabase SQL Editor
            </div>
            <p>Run these 4 files in order from your project&apos;s <code>supabase/migrations/</code> folder:</p>
            <ul className="list-disc pl-5 font-mono text-xs text-slate-600 space-y-0.5">
              <li>001_initial_schema.sql</li>
              <li>002_rls_and_helpers.sql</li>
              <li>003_rpc_transactions.sql</li>
              <li>004_returns_and_cancellations.sql</li>
            </ul>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <KeyRound className="h-4 w-4 text-blue-600" />
              2. Create <code>.env.local</code> in the project root
            </div>
            <pre className="overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100">
{`NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key`}
            </pre>
          </div>

          <div className="flex items-center justify-between pt-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Home
            </Link>
            <Link
              href="/dashboard"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              I&apos;ve configured .env.local → Retry
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
