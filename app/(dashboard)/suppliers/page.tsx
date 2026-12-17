import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { SuppliersClient } from "@/components/tables/SuppliersClient";
import type { Supplier } from "@/types/database";

async function SuppliersLoader() {
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const [{ data: suppliers }, { data: ledger }] = await Promise.all([
    supabase
      .from("suppliers")
      .select("*")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .order("name"),
    supabase
      .from("ledger_entries")
      .select("supplier_id, debit, credit")
      .eq("business_id", ctx.businessId)
      .eq("party_type", "supplier"),
  ]);

  const balMap = new Map<string, number>();
  for (const entry of ledger ?? []) {
    if (!entry.supplier_id) continue;
    const cur = balMap.get(entry.supplier_id) ?? 0;
    // For suppliers: credit = purchase (we owe), debit = payment made
    balMap.set(entry.supplier_id, cur + Number(entry.credit) - Number(entry.debit));
  }

  const enriched = ((suppliers ?? []) as Supplier[]).map((s) => ({
    ...s,
    outstanding: Number(s.opening_balance) + (balMap.get(s.id) ?? 0),
  }));

  return <SuppliersClient businessId={ctx.businessId} initialSuppliers={enriched} />;
}

export default function SuppliersPage() {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading suppliers...</div>}>
      <SuppliersLoader />
    </React.Suspense>
  );
}
