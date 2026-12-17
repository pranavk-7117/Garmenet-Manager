import * as React from "react";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { AppShell } from "@/components/layout/AppShell";

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const ctx = await getActiveBusinessContext();
  return (
    <AppShell businessId={ctx.businessId} businessName={ctx.business.name} userName={ctx.fullName} role={ctx.role}>
      {children}
    </AppShell>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading Garment Manager...
        </div>
      }
    >
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </React.Suspense>
  );
}
