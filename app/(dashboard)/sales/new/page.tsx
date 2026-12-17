import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { SaleForm } from "@/components/forms/SaleForm";
import type { Customer, ProductVariant } from "@/types/database";

async function NewSaleLoader({
  searchParams,
}: {
  searchParams: Promise<{ duplicate?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const [{ data: customers }, { data: variants }] = await Promise.all([
    supabase
      .from("customers")
      .select("*")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("is_walk_in", { ascending: false })
      .order("name"),
    supabase
      .from("product_variants")
      .select("*, products(id, name, article_number, hsn_code, gst_rate, categories(name))")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("sku"),
  ]);

  let duplicateSale = null;
  if (params.duplicate) {
    const [{ data: sale }, { data: items }] = await Promise.all([
      supabase
        .from("sales")
        .select("*")
        .eq("id", params.duplicate)
        .eq("business_id", ctx.businessId)
        .maybeSingle(),
      supabase.from("sale_items").select("*").eq("sale_id", params.duplicate),
    ]);
    if (sale) {
      duplicateSale = {
        sale_type: sale.sale_type as "retail" | "wholesale",
        customer_id: sale.customer_id,
        customer_name: sale.customer_name,
        customer_mobile: sale.customer_mobile,
        discount_amount: Number(sale.discount_amount),
        payment_method: sale.payment_method,
        remarks: sale.remarks,
        items: (items ?? []).map((i) => ({
          variant_id: i.variant_id ?? "",
          product_name: i.product_name,
          article_number: i.article_number ?? "",
          category_name: i.category_name ?? "",
          size: i.size ?? "",
          colour: i.colour ?? "",
          hsn_code: i.hsn_code ?? "",
          quantity: i.quantity,
          unit_price: Number(i.unit_price),
          discount_amount: Number(i.discount_amount),
          gst_rate: Number(i.gst_rate),
        })),
      };
    }
  }

  return (
    <SaleForm
      businessId={ctx.businessId}
      settings={ctx.settings}
      customers={(customers ?? []) as Customer[]}
      variants={(variants ?? []) as ProductVariant[]}
      duplicateSale={duplicateSale}
    />
  );
}

export default function NewSalePage({
  searchParams,
}: {
  searchParams: Promise<{ duplicate?: string }>;
}) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading billing form...</div>}>
      <NewSaleLoader searchParams={searchParams} />
    </React.Suspense>
  );
}
