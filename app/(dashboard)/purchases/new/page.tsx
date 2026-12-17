import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { PurchaseForm } from "@/components/forms/PurchaseForm";
import type { ProductVariant, Supplier } from "@/types/database";

async function NewPurchaseLoader() {
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const [{ data: suppliers }, { data: variants }] = await Promise.all([
    supabase
      .from("suppliers")
      .select("*")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("product_variants")
      .select("*, products(id, name, article_number, hsn_code, gst_rate, categories(name))")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("sku"),
  ]);

  return (
    <PurchaseForm
      businessId={ctx.businessId}
      settings={ctx.settings}
      suppliers={(suppliers ?? []) as Supplier[]}
      variants={(variants ?? []) as ProductVariant[]}
    />
  );
}

export default function NewPurchasePage() {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading purchase form...</div>}>
      <NewPurchaseLoader />
    </React.Suspense>
  );
}
