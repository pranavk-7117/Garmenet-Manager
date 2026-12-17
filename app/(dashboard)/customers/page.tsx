import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { CustomersClient } from "@/components/tables/CustomersClient";
import type { Customer } from "@/types/database";

async function CustomersLoader() {
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const [{ data: customers }, { data: ledger }] = await Promise.all([
    supabase
      .from("customers")
      .select("*")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("ledger_entries")
      .select("customer_id, debit, credit")
      .eq("business_id", ctx.businessId)
      .eq("party_type", "customer"),
  ]);

  const balMap = new Map<string, number>();
  for (const entry of ledger ?? []) {
    if (!entry.customer_id) continue;
    const cur = balMap.get(entry.customer_id) ?? 0;
    balMap.set(entry.customer_id, cur + Number(entry.debit) - Number(entry.credit));
  }

  const enriched = ((customers ?? []) as Customer[]).map((c) => ({
    ...c,
    outstanding: Number(c.opening_balance) + (balMap.get(c.id) ?? 0),
  }));

  return <CustomersClient businessId={ctx.businessId} initialCustomers={enriched} />;
}

export default function CustomersPage() {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading customers...</div>}>
      <CustomersLoader />
    </React.Suspense>
  );
}
