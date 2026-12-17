import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { getTodayISO } from "@/lib/utilities/format";
import { FastPosClient } from "@/components/forms/FastPosClient";
import type { ProductVariant } from "@/types/database";

async function SalesLoader({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();
  const selectedDate = params.date || getTodayISO();

  const [{ data: variants }, { data: bills }] = await Promise.all([
    supabase
      .from("product_variants")
      .select("*, products(id, name, article_number, hsn_code, gst_rate, categories(name))")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("created_at", { ascending: false }),
    supabase
      .from("sales")
      .select("id, invoice_number, sale_date, total_amount, payment_method, status, created_at, sale_items(id, product_name, size, colour, quantity, unit_price, line_total)")
      .eq("business_id", ctx.businessId)
      .eq("sale_date", selectedDate)
      .order("created_at", { ascending: false }),
  ]);

  return (
    <FastPosClient
      businessId={ctx.businessId}
      role={ctx.role}
      variants={(variants ?? []) as ProductVariant[]}
      initialBills={(bills ?? []) as unknown as Parameters<typeof FastPosClient>[0]["initialBills"]}
      selectedDate={selectedDate}
    />
  );
}

export default function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading Fast POS...</div>}>
      <SalesLoader searchParams={searchParams} />
    </React.Suspense>
  );
}
