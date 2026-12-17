import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { BarcodeLabelPrinter } from "@/components/invoices/BarcodeLabelPrinter";
import type { ProductVariant } from "@/types/database";

async function LabelsLoader() {
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const { data: variants } = await supabase
    .from("product_variants")
    .select("*, products(id, name, article_number, hsn_code, gst_rate, categories(name))")
    .eq("business_id", ctx.businessId)
    .eq("is_archived", false)
    .order("created_at", { ascending: false });

  return (
    <BarcodeLabelPrinter
      shopName={ctx.business.name}
      variants={(variants ?? []) as ProductVariant[]}
    />
  );
}

export default function BarcodeLabelsPage() {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading label printer...</div>}>
      <LabelsLoader />
    </React.Suspense>
  );
}
