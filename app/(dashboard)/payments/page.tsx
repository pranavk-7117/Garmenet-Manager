import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { PaymentsClient } from "@/components/tables/PaymentsClient";
import type { Customer, Payment, Purchase, Sale, Supplier } from "@/types/database";

async function PaymentsLoader({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    action?: string;
    customerId?: string;
    supplierId?: string;
  }>;
}) {
  const params = await searchParams;
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const [
    { data: receivables },
    { data: payables },
    { data: payments },
    { data: customers },
    { data: suppliers },
  ] = await Promise.all([
    supabase
      .from("sales")
      .select("*")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .gt("balance_amount", 0)
      .order("sale_date", { ascending: true }),
    supabase
      .from("purchases")
      .select("*")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .gt("balance_amount", 0)
      .order("purchase_date", { ascending: true }),
    supabase
      .from("payments")
      .select("*, customers(name, mobile), suppliers(name, mobile)")
      .eq("business_id", ctx.businessId)
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("customers")
      .select("*")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("suppliers")
      .select("*")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("name"),
  ]);

  return (
    <PaymentsClient
      businessId={ctx.businessId}
      receivables={(receivables ?? []) as Sale[]}
      payables={(payables ?? []) as Purchase[]}
      payments={(payments ?? []) as Payment[]}
      customers={(customers ?? []) as Customer[]}
      suppliers={(suppliers ?? []) as Supplier[]}
      initialTab={params.tab}
      initialAction={params.action}
      initialCustomerId={params.customerId}
      initialSupplierId={params.supplierId}
    />
  );
}

export default function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    action?: string;
    customerId?: string;
    supplierId?: string;
  }>;
}) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading payments...</div>}>
      <PaymentsLoader searchParams={searchParams} />
    </React.Suspense>
  );
}
