"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search, Eye, Ban, PackagePlus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { PaymentStatusBadge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { formatINR, formatDateIN } from "@/lib/utilities/format";
import type { Purchase, UserRole } from "@/types/database";

export function PurchasesClient({
  initialPurchases,
  role,
}: {
  initialPurchases: Purchase[];
  role: UserRole;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialPurchases.filter((p) => {
      if (statusFilter !== "all" && p.payment_status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.purchase_number.toLowerCase().includes(q) ||
        (p.supplier_invoice_number ?? "").toLowerCase().includes(q) ||
        p.supplier_name.toLowerCase().includes(q)
      );
    });
  }, [initialPurchases, search, statusFilter]);

  async function handleCancel(purchase: Purchase) {
    const reason = prompt(`Cancel purchase ${purchase.purchase_number}? Enter reason:`);
    if (reason === null) return;
    const supabase = createClient();
    const { error } = await supabase.rpc("cancel_purchase_tx", {
      p_purchase_id: purchase.id,
      p_reason: reason || "Cancelled by user",
    });
    if (error) {
      toast(error.message, "error");
      return;
    }
    toast(`Purchase ${purchase.purchase_number} cancelled & stock adjusted`);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Purchases</h1>
          <p className="text-sm text-slate-500">Record garment stock purchases from suppliers</p>
        </div>
        <Link href="/purchases/new">
          <Button>
            <Plus className="h-4 w-4" /> New Purchase
          </Button>
        </Link>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search purchase #, supplier invoice #, supplier..."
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
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Purchase #</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Supplier</th>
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
                  <PackagePlus className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                  No purchase bills found.
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs font-semibold">
                    <Link href={`/purchases/${p.id}`} className="text-blue-600 hover:underline">
                      {p.purchase_number}
                    </Link>
                    {p.supplier_invoice_number && (
                      <p className="text-[11px] font-normal text-slate-500">
                        Bill: {p.supplier_invoice_number}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">{formatDateIN(p.purchase_date)}</td>
                  <td className="px-4 py-3 font-medium">{p.supplier_name}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatINR(p.total_amount)}</td>
                  <td className="px-4 py-3 text-right text-emerald-700">{formatINR(p.paid_amount)}</td>
                  <td className="px-4 py-3 text-right text-red-600">{formatINR(p.balance_amount)}</td>
                  <td className="px-4 py-3">
                    <PaymentStatusBadge status={p.payment_status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1">
                      <Link href={`/purchases/${p.id}`}>
                        <Button size="sm" variant="ghost">
                          <Eye className="h-4 w-4" />
                        </Button>
                      </Link>
                      {p.status === "active" && (role === "owner" || role === "accountant") && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleCancel(p)}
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
      </Card>

      <div className="space-y-3 md:hidden">
        {filtered.map((p) => (
          <Link key={p.id} href={`/purchases/${p.id}`} className="block">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-semibold">{p.supplier_name}</p>
                    <p className="text-xs text-slate-500">
                      {p.purchase_number} · {formatDateIN(p.purchase_date)}
                    </p>
                  </div>
                  <PaymentStatusBadge status={p.payment_status} />
                </div>
                <div className="mt-2 flex justify-between text-sm">
                  <span>Total: <strong>{formatINR(p.total_amount)}</strong></span>
                  {Number(p.balance_amount) > 0 && (
                    <span className="text-red-600">Due: {formatINR(p.balance_amount)}</span>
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
