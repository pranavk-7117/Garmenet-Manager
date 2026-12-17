import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { PurchasesClient } from "@/components/tables/PurchasesClient";
import type { Purchase } from "@/types/database";

async function PurchasesLoader() {
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const { data: purchases } = await supabase
    .from("purchases")
    .select("*")
    .eq("business_id", ctx.businessId)
    .order("purchase_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);

  return <PurchasesClient initialPurchases={(purchases ?? []) as Purchase[]} role={ctx.role} />;
}

export default function PurchasesPage() {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading purchases...</div>}>
      <PurchasesLoader />
    </React.Suspense>
  );
}
