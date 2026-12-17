"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShoppingBag,
  PackagePlus,
  IndianRupee,
  Boxes,
  Receipt,
  AlertTriangle,
  Plus,
  ArrowUpRight,
  ArrowDownLeft,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PaymentStatusBadge } from "@/components/ui/badge";
import { formatINR, formatDateIN, type DashboardPeriod } from "@/lib/utilities/format";

export interface DashboardData {
  period: DashboardPeriod;
  from: string;
  to: string;
  periodLabel: string;
  salesTotal: number;
  purchasesTotal: number;
  receivablesTotal: number;
  payablesTotal: number;
  stockValue: number;
  expensesTotal: number;
  recentSales: Array<{
    id: string;
    invoice_number: string;
    sale_date: string;
    customer_name: string;
    total_amount: number;
    balance_amount: number;
    payment_status: string;
  }>;
  pendingCustomers: Array<{
    id: string;
    invoice_number: string;
    customer_name: string;
    sale_date: string;
    balance_amount: number;
  }>;
  pendingSuppliers: Array<{
    id: string;
    purchase_number: string;
    supplier_name: string;
    purchase_date: string;
    balance_amount: number;
  }>;
  lowStockItems: Array<{
    id: string;
    sku: string;
    size: string;
    colour: string;
    available_qty: number;
    min_stock_level: number;
    product_name: string;
  }>;
  monthlyChart: Array<{
    month: string;
    sales: number;
    purchases: number;
  }>;
}

const PERIOD_OPTIONS: Array<{ value: DashboardPeriod; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "this_week", label: "This Week" },
  { value: "this_month", label: "This Month" },
  { value: "this_fy", label: "This FY" },
  { value: "custom", label: "Custom" },
];

export function DashboardClient({ data }: { data: DashboardData }) {
  const router = useRouter();
  const [customFrom, setCustomFrom] = React.useState(data.from);
  const [customTo, setCustomTo] = React.useState(data.to);

  function selectPeriod(period: DashboardPeriod) {
    if (period === "custom") {
      router.push(`/dashboard?period=custom&from=${customFrom}&to=${customTo}`);
    } else {
      router.push(`/dashboard?period=${period}`);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Period Filter */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Dashboard
          </h1>
          <p className="text-sm text-slate-500">
            Showing metrics for <span className="font-medium text-slate-700 dark:text-slate-300">{data.periodLabel}</span> ({formatDateIN(data.from)} – {formatDateIN(data.to)})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => selectPeriod(opt.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                data.period === opt.value
                  ? "bg-blue-600 text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {data.period === "custom" && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">From</label>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 px-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">To</label>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 px-2.5 text-sm"
            />
          </div>
          <Button size="sm" onClick={() => selectPeriod("custom")}>
            Apply Range
          </Button>
        </div>
      )}

      {/* Quick Actions */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Add Sale", href: "/sales/new", icon: Plus, color: "bg-blue-600 text-white hover:bg-blue-700" },
          { label: "Add Purchase", href: "/purchases/new", icon: PackagePlus, color: "bg-white text-slate-800 border border-slate-200 hover:bg-slate-50" },
          { label: "Receive Payment", href: "/payments?action=receive", icon: ArrowDownLeft, color: "bg-white text-emerald-700 border border-emerald-200 hover:bg-emerald-50" },
          { label: "Make Payment", href: "/payments?action=pay", icon: ArrowUpRight, color: "bg-white text-slate-800 border border-slate-200 hover:bg-slate-50" },
          { label: "Add Product", href: "/inventory?action=new", icon: Boxes, color: "bg-white text-slate-800 border border-slate-200 hover:bg-slate-50" },
          { label: "Add Expense", href: "/expenses?action=new", icon: Receipt, color: "bg-white text-slate-800 border border-slate-200 hover:bg-slate-50" },
        ].map((action) => (
          <Link
            key={action.label}
            href={action.href}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold shadow-2xs transition-colors ${action.color}`}
          >
            <action.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{action.label}</span>
          </Link>
        ))}
      </div>

      {/* 6 Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">Sales ({data.periodLabel})</p>
              <ShoppingBag className="h-5 w-5 text-blue-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
              {formatINR(data.salesTotal)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">Purchases ({data.periodLabel})</p>
              <PackagePlus className="h-5 w-5 text-indigo-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
              {formatINR(data.purchasesTotal)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">Outstanding Receivables</p>
              <IndianRupee className="h-5 w-5 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-600">
              {formatINR(data.receivablesTotal)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">Outstanding Payables</p>
              <IndianRupee className="h-5 w-5 text-red-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-red-600">
              {formatINR(data.payablesTotal)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">Current Stock Value</p>
              <Boxes className="h-5 w-5 text-slate-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
              {formatINR(data.stockValue)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">Expenses ({data.periodLabel})</p>
              <Receipt className="h-5 w-5 text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
              {formatINR(data.expensesTotal)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Grid: Chart + Low Stock + Recent & Pending */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Monthly Business Performance (Sales vs Purchases)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              {data.monthlyChart.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  Record sales or purchases to see monthly trends.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthlyChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip formatter={(val) => formatINR(Number(val))} />
                    <Bar dataKey="sales" name="Sales" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="purchases" name="Purchases" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Low Stock Alerts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Low-Stock Alerts
            </CardTitle>
            <Link href="/inventory?filter=low_stock" className="text-xs font-medium text-blue-600 hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {data.lowStockItems.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">All stock levels are healthy.</p>
            ) : (
              <div className="space-y-2.5">
                {data.lowStockItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {item.product_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {item.sku} · {item.size} / {item.colour}
                      </p>
                    </div>
                    <span
                      className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                        item.available_qty <= 0
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {item.available_qty} left
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Grid: Recent Transactions, Pending Customer Dues, Pending Supplier Dues */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Sales</CardTitle>
            <Link href="/sales" className="text-xs font-medium text-blue-600 hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {data.recentSales.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No sales recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.recentSales.map((s) => (
                  <Link
                    key={s.id}
                    href={`/sales/${s.id}`}
                    className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 text-sm hover:bg-slate-50 dark:border-slate-800"
                  >
                    <div>
                      <p className="font-medium text-slate-900 dark:text-slate-100">{s.customer_name}</p>
                      <p className="text-xs text-slate-500">
                        {s.invoice_number} · {formatDateIN(s.sale_date)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatINR(s.total_amount)}
                      </p>
                      <PaymentStatusBadge status={s.payment_status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Pending Customer Dues</CardTitle>
            <Link href="/payments?tab=receivables" className="text-xs font-medium text-blue-600 hover:underline">
              Collect
            </Link>
          </CardHeader>
          <CardContent>
            {data.pendingCustomers.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No pending customer dues.</p>
            ) : (
              <div className="space-y-2.5">
                {data.pendingCustomers.map((c) => (
                  <Link
                    key={c.id}
                    href={`/sales/${c.id}`}
                    className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 text-sm hover:bg-slate-50 dark:border-slate-800"
                  >
                    <div>
                      <p className="font-medium">{c.customer_name}</p>
                      <p className="text-xs text-slate-500">{c.invoice_number} · {formatDateIN(c.sale_date)}</p>
                    </div>
                    <span className="font-semibold text-emerald-700">{formatINR(c.balance_amount)}</span>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Pending Supplier Dues</CardTitle>
            <Link href="/payments?tab=payables" className="text-xs font-medium text-blue-600 hover:underline">
              Pay
            </Link>
          </CardHeader>
          <CardContent>
            {data.pendingSuppliers.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No pending supplier dues.</p>
            ) : (
              <div className="space-y-2.5">
                {data.pendingSuppliers.map((p) => (
                  <Link
                    key={p.id}
                    href={`/purchases/${p.id}`}
                    className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 text-sm hover:bg-slate-50 dark:border-slate-800"
                  >
                    <div>
                      <p className="font-medium">{p.supplier_name}</p>
                      <p className="text-xs text-slate-500">{p.purchase_number} · {formatDateIN(p.purchase_date)}</p>
                    </div>
                    <span className="font-semibold text-red-600">{formatINR(p.balance_amount)}</span>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
