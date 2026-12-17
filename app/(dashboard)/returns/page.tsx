import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { getTodayISO } from "@/lib/utilities/format";
import { ReturnsClient } from "@/components/tables/ReturnsClient";
import type { ProductVariant } from "@/types/database";

async function ReturnsLoader({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; date?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();
  const today = getTodayISO();
  const from = params.from || params.date || today;
  const to = params.to || params.date || today;

  const [{ data: sales }, { data: recentReturns }, { data: variants }] = await Promise.all([
    supabase
      .from("sales")
      .select("id, invoice_number, sale_date, customer_id, customer_name, total_amount, payment_method, sale_items(id, variant_id, product_name, size, colour, quantity, unit_price, discount_amount, line_total)")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .gte("sale_date", from)
      .lte("sale_date", to)
      .order("created_at", { ascending: false }),
    supabase
      .from("sales_returns")
      .select("id, return_number, return_date, total_amount, refund_method, reason")
      .eq("business_id", ctx.businessId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("product_variants")
      .select("*, products(id, name, article_number, hsn_code, gst_rate, categories(name))")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("created_at", { ascending: false }),
  ]);

  return (
    <ReturnsClient
      businessId={ctx.businessId}
      fromDate={from}
      toDate={to}
      sales={(sales ?? []) as unknown as Parameters<typeof ReturnsClient>[0]["sales"]}
      recentReturns={recentReturns ?? []}
      variants={(variants ?? []) as ProductVariant[]}
    />
  );
}

export default function ReturnsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; date?: string }>;
}) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading returns...</div>}>
      <ReturnsLoader searchParams={searchParams} />
    </React.Suspense>
  );
}
