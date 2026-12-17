import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { getPeriodDateRange, type DashboardPeriod } from "@/lib/utilities/format";
import { DashboardClient, type DashboardData } from "@/components/charts/DashboardClient";

async function DashboardLoader({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const period = (params.period as DashboardPeriod) || "today";
  const range = getPeriodDateRange(period, params.from, params.to);

  const [
    { data: periodSales },
    { data: periodPurchases },
    { data: periodExpenses },
    { data: unpaidSales },
    { data: unpaidPurchases },
    { data: variants },
    { data: recentSales },
    { data: chartSales },
    { data: chartPurchases },
  ] = await Promise.all([
    supabase
      .from("sales")
      .select("total_amount")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .gte("sale_date", range.from)
      .lte("sale_date", range.to),
    supabase
      .from("purchases")
      .select("total_amount")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .gte("purchase_date", range.from)
      .lte("purchase_date", range.to),
    supabase
      .from("expenses")
      .select("amount")
      .eq("business_id", ctx.businessId)
      .gte("expense_date", range.from)
      .lte("expense_date", range.to),
    supabase
      .from("sales")
      .select("id, invoice_number, customer_name, sale_date, balance_amount")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .gt("balance_amount", 0)
      .order("sale_date", { ascending: true })
      .limit(50),
    supabase
      .from("purchases")
      .select("id, purchase_number, supplier_name, purchase_date, balance_amount")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .gt("balance_amount", 0)
      .order("purchase_date", { ascending: true })
      .limit(50),
    supabase
      .from("product_variants")
      .select("id, sku, size, colour, available_qty, min_stock_level, purchase_price, avg_cost_price, products(name)")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false),
    supabase
      .from("sales")
      .select("id, invoice_number, sale_date, customer_name, total_amount, balance_amount, payment_status")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("sales")
      .select("sale_date, total_amount")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .order("sale_date", { ascending: true })
      .limit(500),
    supabase
      .from("purchases")
      .select("purchase_date, total_amount")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .order("purchase_date", { ascending: true })
      .limit(500),
  ]);

  const salesTotal = (periodSales ?? []).reduce((s, r) => s + Number(r.total_amount), 0);
  const purchasesTotal = (periodPurchases ?? []).reduce((s, r) => s + Number(r.total_amount), 0);
  const expensesTotal = (periodExpenses ?? []).reduce((s, r) => s + Number(r.amount), 0);
  const receivablesTotal = (unpaidSales ?? []).reduce((s, r) => s + Number(r.balance_amount), 0);
  const payablesTotal = (unpaidPurchases ?? []).reduce((s, r) => s + Number(r.balance_amount), 0);

  const stockValue = (variants ?? []).reduce((sum, v) => {
    const cost = Number(v.avg_cost_price) > 0 ? Number(v.avg_cost_price) : Number(v.purchase_price);
    return sum + Math.max(0, Number(v.available_qty)) * cost;
  }, 0);

  const lowStockItems = (variants ?? [])
    .filter((v) => v.available_qty <= v.min_stock_level)
    .slice(0, 6)
    .map((v) => {
      const prod = Array.isArray(v.products) ? v.products[0] : v.products;
      return {
        id: v.id,
        sku: v.sku,
        size: v.size,
        colour: v.colour,
        available_qty: v.available_qty,
        min_stock_level: v.min_stock_level,
        product_name: prod?.name ?? "Garment",
      };
    });

  // Group chart by YYYY-MM
  const monthMap = new Map<string, { sales: number; purchases: number }>();
  for (const s of chartSales ?? []) {
    const m = s.sale_date.slice(0, 7);
    const cur = monthMap.get(m) ?? { sales: 0, purchases: 0 };
    cur.sales += Number(s.total_amount);
    monthMap.set(m, cur);
  }
  for (const p of chartPurchases ?? []) {
    const m = p.purchase_date.slice(0, 7);
    const cur = monthMap.get(m) ?? { sales: 0, purchases: 0 };
    cur.purchases += Number(p.total_amount);
    monthMap.set(m, cur);
  }
  const monthlyChart = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([month, vals]) => ({ month, ...vals }));

  const data: DashboardData = {
    period,
    from: range.from,
    to: range.to,
    periodLabel: range.label,
    salesTotal,
    purchasesTotal,
    receivablesTotal,
    payablesTotal,
    stockValue,
    expensesTotal,
    recentSales: recentSales ?? [],
    pendingCustomers: (unpaidSales ?? []).slice(0, 5),
    pendingSuppliers: (unpaidPurchases ?? []).slice(0, 5),
    lowStockItems,
    monthlyChart,
  };

  return <DashboardClient data={data} />;
}

export default function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading dashboard...</div>}>
      <DashboardLoader searchParams={searchParams} />
    </React.Suspense>
  );
}
