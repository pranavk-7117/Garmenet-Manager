"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search, Eye, Copy, Ban, ShoppingBag } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { PaymentStatusBadge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { formatINR, formatDateIN } from "@/lib/utilities/format";
import type { Sale, UserRole } from "@/types/database";

export function SalesClient({
  initialSales,
  role,
}: {
  initialSales: Sale[];
  role: UserRole;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialSales.filter((s) => {
      if (statusFilter !== "all" && s.payment_status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.invoice_number.toLowerCase().includes(q) ||
        s.customer_name.toLowerCase().includes(q) ||
        (s.customer_mobile ?? "").toLowerCase().includes(q)
      );
    });
  }, [initialSales, search, statusFilter]);

  async function handleCancel(sale: Sale) {
    const reason = prompt(`Cancel invoice ${sale.invoice_number}? Enter reason:`);
    if (reason === null) return;
    const supabase = createClient();
    const { error } = await supabase.rpc("cancel_sale_tx", {
      p_sale_id: sale.id,
      p_reason: reason || "Cancelled by user",
    });
    if (error) {
      toast(error.message, "error");
      return;
    }
    toast(`Invoice ${sale.invoice_number} cancelled & stock restored`);
    router.refresh();
  }

  const totalSales = filtered
    .filter((s) => s.status === "active")
    .reduce((sum, s) => sum + Number(s.total_amount), 0);
  const totalBalance = filtered
    .filter((s) => s.status === "active")
    .reduce((sum, s) => sum + Number(s.balance_amount), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Sales</h1>
          <p className="text-sm text-slate-500">
            Retail &amp; wholesale invoices · {filtered.length} records · Total:{" "}
            <strong>{formatINR(totalSales)}</strong> · Due:{" "}
            <strong className="text-emerald-700">{formatINR(totalBalance)}</strong>
          </p>
        </div>
        <Link href="/sales/new">
          <Button>
            <Plus className="h-4 w-4" /> New Sale
          </Button>
        </Link>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search invoice #, customer name, mobile..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="sm:w-44"
        >
          <option value="all">All Statuses</option>
          <option value="paid">Paid</option>
          <option value="partially_paid">Partially Paid</option>
          <option value="unpaid">Unpaid</option>
          <option value="cancelled">Cancelled</option>
        </Select>
      </div>

      <Card className="hidden md:block overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    <ShoppingBag className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                    No sales invoices found.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">
                      <Link href={`/sales/${s.id}`} className="text-blue-600 hover:underline">
                        {s.invoice_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{formatDateIN(s.sale_date)}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{s.customer_name}</p>
                      {s.customer_mobile && (
                        <p className="text-xs text-slate-500">{s.customer_mobile}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">{formatINR(s.total_amount)}</td>
                    <td className="px-4 py-3 text-right text-emerald-700">{formatINR(s.paid_amount)}</td>
                    <td className="px-4 py-3 text-right font-medium">{formatINR(s.balance_amount)}</td>
                    <td className="px-4 py-3">
                      <PaymentStatusBadge status={s.payment_status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <Link href={`/sales/${s.id}`}>
                          <Button size="sm" variant="ghost" title="View / Print">
                            <Eye className="h-4 w-4" />
                          </Button>
                        </Link>
                        <Link href={`/sales/new?duplicate=${s.id}`}>
                          <Button size="sm" variant="ghost" title="Duplicate">
                            <Copy className="h-4 w-4" />
                          </Button>
                        </Link>
                        {s.status === "active" && (role === "owner" || role === "accountant") && (
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Cancel Invoice"
                            onClick={() => handleCancel(s)}
                            className="text-red-600 hover:bg-red-50"
                          >
                            <Ban className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="space-y-3 md:hidden">
        {filtered.map((s) => (
          <Link key={s.id} href={`/sales/${s.id}`} className="block">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-semibold">{s.customer_name}</p>
                    <p className="text-xs text-slate-500">
                      {s.invoice_number} · {formatDateIN(s.sale_date)}
                    </p>
                  </div>
                  <PaymentStatusBadge status={s.payment_status} />
                </div>
                <div className="mt-2 flex justify-between text-sm">
                  <span>Total: <strong>{formatINR(s.total_amount)}</strong></span>
                  {Number(s.balance_amount) > 0 && (
                    <span className="text-red-600">Due: {formatINR(s.balance_amount)}</span>
                  )}
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
