import * as React from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { getIndianFinancialYear } from "@/lib/utilities/format";
import { calculateGrossProfit } from "@/lib/calculations/invoice";
import { ReportsClient, type ReportsData } from "@/components/tables/ReportsClient";

async function ReportsLoader({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getActiveBusinessContext();
  if (ctx.role === "employee") {
    redirect("/dashboard");
  }

  const fy = getIndianFinancialYear();
  const from = params.from || fy.from;
  const to = params.to || fy.to;
  const supabase = await createClient();

  const [
    { data: sales },
    { data: purchases },
    { data: expenses },
    { data: payments },
    { data: variants },
  ] = await Promise.all([
    supabase
      .from("sales")
      .select("id, gst_amount, total_amount, sale_items(variant_id, product_name, quantity, unit_price, cost_price, discount_amount)")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .gte("sale_date", from)
      .lte("sale_date", to),
    supabase
      .from("purchases")
      .select("gst_amount, total_amount")
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .gte("purchase_date", from)
      .lte("purchase_date", to),
    supabase
      .from("expenses")
      .select("category_name, amount")
      .eq("business_id", ctx.businessId)
      .gte("expense_date", from)
      .lte("expense_date", to),
    supabase
      .from("payments")
      .select("direction, amount")
      .eq("business_id", ctx.businessId)
      .gte("payment_date", from)
      .lte("payment_date", to),
    supabase
      .from("product_variants")
      .select("id, sku, size, colour, available_qty, purchase_price, avg_cost_price, products(name)")
      .eq("business_id", ctx.businessId)
      .eq("is_archived", false)
      .gt("available_qty", 0),
  ]);

  const allSaleItems: Array<{
    variant_id: string | null;
    product_name: string;
    quantity: number;
    unitPrice: number;
    costPrice: number;
    discountAmount: number;
  }> = [];

  for (const s of sales ?? []) {
    const items = Array.isArray(s.sale_items) ? s.sale_items : [];
    for (const i of items) {
      allSaleItems.push({
        variant_id: i.variant_id,
        product_name: i.product_name,
        quantity: Number(i.quantity),
        unitPrice: Number(i.unit_price),
        costPrice: Number(i.cost_price),
        discountAmount: Number(i.discount_amount),
      });
    }
  }

  const pnl = calculateGrossProfit(allSaleItems);
  const totalExpenses = (expenses ?? []).reduce((s, e) => s + Number(e.amount), 0);
  const gstCollected = (sales ?? []).reduce((s, r) => s + Number(r.gst_amount), 0);
  const gstPaid = (purchases ?? []).reduce((s, r) => s + Number(r.gst_amount), 0);
  const purchasesTotal = (purchases ?? []).reduce((s, r) => s + Number(r.total_amount), 0);

  const cashIn = (payments ?? [])
    .filter((p) => p.direction === "in")
    .reduce((s, p) => s + Number(p.amount), 0);
  const cashOut =
    (payments ?? [])
      .filter((p) => p.direction === "out")
      .reduce((s, p) => s + Number(p.amount), 0) + totalExpenses;

  // Best sellers
  const sellerMap = new Map<string, { qty_sold: number; revenue: number }>();
  const soldVariantIds = new Set<string>();
  for (const item of allSaleItems) {
    if (item.variant_id) soldVariantIds.add(item.variant_id);
    const cur = sellerMap.get(item.product_name) ?? { qty_sold: 0, revenue: 0 };
    cur.qty_sold += item.quantity;
    cur.revenue += item.quantity * item.unitPrice - item.discountAmount;
    sellerMap.set(item.product_name, cur);
  }
  const bestSellers = Array.from(sellerMap.entries())
    .map(([product_name, vals]) => ({ product_name, ...vals }))
    .sort((a, b) => b.qty_sold - a.qty_sold)
    .slice(0, 10);

  // Slow moving
  const slowMoving = (variants ?? [])
    .filter((v) => !soldVariantIds.has(v.id))
    .slice(0, 15)
    .map((v) => {
      const prod = Array.isArray(v.products) ? v.products[0] : v.products;
      const cost = Number(v.avg_cost_price) > 0 ? Number(v.avg_cost_price) : Number(v.purchase_price);
      return {
        sku: v.sku,
        product_name: prod?.name ?? "Garment",
        size: v.size,
        colour: v.colour,
        available_qty: v.available_qty,
        stock_value: v.available_qty * cost,
      };
    });

  // Expense breakdown
  const expMap = new Map<string, number>();
  for (const e of expenses ?? []) {
    expMap.set(e.category_name, (expMap.get(e.category_name) ?? 0) + Number(e.amount));
  }
  const expenseBreakdown = Array.from(expMap.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  const data: ReportsData = {
    from,
    to,
    salesRevenue: pnl.revenue,
    cogs: pnl.cogs,
    grossProfit: pnl.grossProfit,
    marginPercent: pnl.marginPercent,
    totalExpenses,
    netProfit: pnl.grossProfit - totalExpenses,
    gstCollected,
    gstPaid,
    purchasesTotal,
    cashIn,
    cashOut,
    bestSellers,
    slowMoving,
    expenseBreakdown,
  };

  return <ReportsClient data={data} />;
}

export default function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Generating reports...</div>}>
      <ReportsLoader searchParams={searchParams} />
    </React.Suspense>
  );
}
