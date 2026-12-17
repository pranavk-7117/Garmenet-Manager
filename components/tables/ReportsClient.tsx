"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PrintButton } from "@/components/invoices/PrintButton";
import { formatINR, formatDateIN } from "@/lib/utilities/format";

export interface ReportsData {
  from: string;
  to: string;
  salesRevenue: number;
  cogs: number;
  grossProfit: number;
  marginPercent: number;
  totalExpenses: number;
  netProfit: number;
  gstCollected: number;
  gstPaid: number;
  purchasesTotal: number;
  cashIn: number;
  cashOut: number;
  bestSellers: Array<{
    product_name: string;
    qty_sold: number;
    revenue: number;
  }>;
  slowMoving: Array<{
    sku: string;
    product_name: string;
    size: string;
    colour: string;
    available_qty: number;
    stock_value: number;
  }>;
  expenseBreakdown: Array<{
    category: string;
    amount: number;
  }>;
}

export function ReportsClient({ data }: { data: ReportsData }) {
  const router = useRouter();
  const [from, setFrom] = React.useState(data.from);
  const [to, setTo] = React.useState(data.to);

  function applyFilter(e: React.FormEvent) {
    e.preventDefault();
    router.push(`/reports?from=${from}&to=${to}`);
  }

  function exportAllReports() {
    const wb = XLSX.utils.book_new();
    const pnlSheet = XLSX.utils.json_to_sheet([
      { Metric: "Sales Revenue", Amount: data.salesRevenue },
      { Metric: "Cost of Goods Sold (COGS)", Amount: data.cogs },
      { Metric: "Gross Profit", Amount: data.grossProfit },
      { Metric: "Gross Margin (%)", Amount: data.marginPercent },
      { Metric: "Operating Expenses", Amount: data.totalExpenses },
      { Metric: "Net Profit", Amount: data.netProfit },
      { Metric: "GST Collected (Output)", Amount: data.gstCollected },
      { Metric: "GST Paid on Purchases (Input)", Amount: data.gstPaid },
    ]);
    XLSX.utils.book_append_sheet(wb, pnlSheet, "Profit & Loss");
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(data.bestSellers),
      "Best Sellers"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(data.slowMoving),
      "Slow Moving Stock"
    );
    XLSX.writeFile(wb, `garment-reports-${data.from}-to-${data.to}.xlsx`);
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Reports &amp; Analytics
          </h1>
          <p className="text-sm text-slate-500">
            Period: {formatDateIN(data.from)} – {formatDateIN(data.to)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={exportAllReports}>
            <Download className="h-4 w-4" /> Export Excel
          </Button>
          <PrintButton label="Print Report" />
        </div>
      </div>

      <form
        onSubmit={applyFilter}
        className="no-print flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
      >
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">From Date</label>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">To Date</label>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <Button type="submit">Apply Date Range</Button>
      </form>

      {/* P&L and GST Cards */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profit &amp; Loss (COGS Method)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Net Sales Revenue</span>
              <span className="font-medium">{formatINR(data.salesRevenue)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Cost of Goods Sold (Actual COGS)</span>
              <span className="text-red-600">-{formatINR(data.cogs)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2 font-semibold">
              <span>Gross Profit ({data.marginPercent}%)</span>
              <span className="text-blue-600">{formatINR(data.grossProfit)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Operating Expenses</span>
              <span className="text-red-600">-{formatINR(data.totalExpenses)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold">
              <span>Net Profit</span>
              <span className={data.netProfit >= 0 ? "text-emerald-600" : "text-red-600"}>
                {formatINR(data.netProfit)}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>GST &amp; Cash Book Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Output GST (Collected on Sales)</span>
              <span className="font-medium">{formatINR(data.gstCollected)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Input GST (Paid on Purchases)</span>
              <span className="font-medium">{formatINR(data.gstPaid)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2 font-semibold">
              <span>Net GST Liability</span>
              <span>{formatINR(data.gstCollected - data.gstPaid)}</span>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-slate-600">Total Receipts (Cash/Bank In)</span>
              <span className="text-emerald-700 font-medium">{formatINR(data.cashIn)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Total Payouts (Suppliers + Expenses)</span>
              <span className="text-red-600 font-medium">{formatINR(data.cashOut)}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Best Sellers & Expense Breakdown */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Best-Selling Garments</CardTitle>
          </CardHeader>
          <CardContent>
            {data.bestSellers.length === 0 ? (
              <p className="text-sm text-slate-500">No sales in this period.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Product</th>
                    <th className="py-2 text-right">Qty Sold</th>
                    <th className="py-2 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.bestSellers.map((b) => (
                    <tr key={b.product_name}>
                      <td className="py-2 font-medium">{b.product_name}</td>
                      <td className="py-2 text-right">{b.qty_sold}</td>
                      <td className="py-2 text-right font-semibold">{formatINR(b.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Expenses by Category</CardTitle>
          </CardHeader>
          <CardContent>
            {data.expenseBreakdown.length === 0 ? (
              <p className="text-sm text-slate-500">No expenses in this period.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Category</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.expenseBreakdown.map((e) => (
                    <tr key={e.category}>
                      <td className="py-2 font-medium">{e.category}</td>
                      <td className="py-2 text-right font-semibold">{formatINR(e.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Slow-moving Inventory */}
      <Card>
        <CardHeader>
          <CardTitle>Slow-Moving Inventory (In Stock, 0 Sold in Period)</CardTitle>
        </CardHeader>
        <CardContent>
          {data.slowMoving.length === 0 ? (
            <p className="text-sm text-slate-500">No slow-moving stock found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">SKU</th>
                    <th className="py-2">Product</th>
                    <th className="py-2">Size / Colour</th>
                    <th className="py-2 text-right">In Stock</th>
                    <th className="py-2 text-right">Stock Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.slowMoving.map((s) => (
                    <tr key={s.sku}>
                      <td className="py-2 font-mono text-xs">{s.sku}</td>
                      <td className="py-2 font-medium">{s.product_name}</td>
                      <td className="py-2">{s.size} / {s.colour}</td>
                      <td className="py-2 text-right">{s.available_qty}</td>
                      <td className="py-2 text-right font-semibold">{formatINR(s.stock_value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
