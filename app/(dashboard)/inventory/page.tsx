import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { InventoryClient } from "@/components/tables/InventoryClient";
import type { Category, ProductVariant, Supplier } from "@/types/database";

async function InventoryLoader({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; action?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const [{ data: variants }, { data: categories }, { data: suppliers }] = await Promise.all([
    supabase
      .from("product_variants")
      .select("*, products(id, name, article_number, category_id, hsn_code, gst_rate, categories(name))")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("created_at", { ascending: false }),
    supabase
      .from("categories")
      .select("*")
      .eq("business_id", ctx.businessId)
      .order("name"),
    supabase
      .from("suppliers")
      .select("*")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("name"),
  ]);

  return (
    <InventoryClient
      businessId={ctx.businessId}
      role={ctx.role}
      initialVariants={(variants ?? []) as ProductVariant[]}
      categories={(categories ?? []) as Category[]}
      suppliers={(suppliers ?? []) as Supplier[]}
      initialQuery={params.q ?? ""}
      initialFilter={params.filter ?? "all"}
      initialAction={params.action}
    />
  );
}

export default function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; action?: string }>;
}) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading inventory...</div>}>
      <InventoryLoader searchParams={searchParams} />
    </React.Suspense>
  );
}
