import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { ExpensesClient, type ExpenseShortcut } from "@/components/tables/ExpensesClient";
import type { Expense } from "@/types/database";

async function ExpensesLoader({
  searchParams,
}: {
  searchParams: Promise<{ action?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const [{ data: expenses }, { data: categories }, { data: shortcuts }] = await Promise.all([
    supabase
      .from("expenses")
      .select("*")
      .eq("business_id", ctx.businessId)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("expense_categories")
      .select("id, name")
      .eq("business_id", ctx.businessId)
      .order("name"),
    supabase
      .from("expense_shortcuts")
      .select("id, label, category_name, default_amount, payment_method, vendor_or_note")
      .eq("business_id", ctx.businessId)
      .order("created_at"),
  ]);

  return (
    <ExpensesClient
      businessId={ctx.businessId}
      role={ctx.role}
      initialExpenses={(expenses ?? []) as Expense[]}
      categories={categories ?? []}
      shortcuts={(shortcuts ?? []) as ExpenseShortcut[]}
      initialAction={params.action}
    />
  );
}

export default function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string }>;
}) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading expenses...</div>}>
      <ExpensesLoader searchParams={searchParams} />
    </React.Suspense>
  );
}
