import * as React from "react";
import { redirect } from "next/navigation";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { SettingsClient } from "@/components/forms/SettingsClient";

async function SettingsLoader() {
  const ctx = await getActiveBusinessContext();
  if (ctx.role !== "owner") {
    redirect("/dashboard");
  }
  return <SettingsClient business={ctx.business} settings={ctx.settings} />;
}

export default function SettingsPage() {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading settings...</div>}>
      <SettingsLoader />
    </React.Suspense>
  );
}
