import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { SalesClient } from "@/components/tables/SalesClient";
import type { Sale } from "@/types/database";

async function SalesLoader() {
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const { data: sales } = await supabase
    .from("sales")
    .select("*")
    .eq("business_id", ctx.businessId)
    .order("sale_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);

  return <SalesClient initialSales={(sales ?? []) as Sale[]} role={ctx.role} />;
}

export default function SalesPage() {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading sales...</div>}>
      <SalesLoader />
    </React.Suspense>
  );
}
