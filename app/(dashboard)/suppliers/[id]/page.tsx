import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR, formatDateIN } from "@/lib/utilities/format";
import { PrintButton } from "@/components/invoices/PrintButton";

async function SupplierProfileLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const [{ data: supplier }, { data: ledger }, { data: purchases }] = await Promise.all([
    supabase
      .from("suppliers")
      .select("*")
      .eq("id", id)
      .eq("business_id", ctx.businessId)
      .maybeSingle(),
    supabase
      .from("ledger_entries")
      .select("*")
      .eq("supplier_id", id)
      .eq("business_id", ctx.businessId)
      .order("entry_date", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("purchases")
      .select("id, total_amount")
      .eq("supplier_id", id)
      .eq("business_id", ctx.businessId)
      .eq("status", "active"),
  ]);

  if (!supplier) notFound();

  const rowsWithBalance = (ledger ?? []).reduce<
    Array<(typeof ledger extends (infer U)[] | null ? U : never) & { running_balance: number }>
  >((acc, e) => {
    const prev = acc.length > 0 ? acc[acc.length - 1].running_balance : Number(supplier.opening_balance);
    acc.push({ ...e, running_balance: prev + Number(e.credit) - Number(e.debit) });
    return acc;
  }, []);
  const running =
    rowsWithBalance.length > 0
      ? rowsWithBalance[rowsWithBalance.length - 1].running_balance
      : Number(supplier.opening_balance);

  const totalPurchases = (purchases ?? []).reduce((s, r) => s + Number(r.total_amount), 0);
  const totalPaid = (ledger ?? [])
    .filter((l) => l.entry_type === "payment_out")
    .reduce((s, l) => s + Number(l.debit), 0);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/suppliers" className="rounded-lg p-2 hover:bg-slate-100">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold">{supplier.name}</h1>
            <p className="text-sm text-slate-500">
              {supplier.mobile ?? "No mobile"} {supplier.gstin ? `· GSTIN: ${supplier.gstin}` : ""}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/payments?action=pay&supplierId=${supplier.id}`}
            className="inline-flex h-9 items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"
          >
            Make Payment
          </Link>
          <PrintButton label="Print Statement" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Total Purchases</p>
            <p className="mt-1 text-xl font-bold">{formatINR(totalPurchases)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Total Paid</p>
            <p className="mt-1 text-xl font-bold text-emerald-600">{formatINR(totalPaid)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Payable Balance</p>
            <p className="mt-1 text-xl font-bold text-red-600">{formatINR(running)}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Supplier Ledger</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Particulars</th>
                  <th className="px-3 py-2.5 text-right">Credit / Bill (₹)</th>
                  <th className="px-3 py-2.5 text-right">Debit / Paid (₹)</th>
                  <th className="px-3 py-2.5 text-right">Balance (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-3 py-2.5">-</td>
                  <td className="px-3 py-2.5 font-medium">Opening Balance</td>
                  <td className="px-3 py-2.5 text-right">{formatINR(supplier.opening_balance)}</td>
                  <td className="px-3 py-2.5 text-right">-</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{formatINR(supplier.opening_balance)}</td>
                </tr>
                {rowsWithBalance.map((row) => (
                  <tr key={row.id}>
                    <td className="px-3 py-2.5">{formatDateIN(row.entry_date)}</td>
                    <td className="px-3 py-2.5">{row.description}</td>
                    <td className="px-3 py-2.5 text-right">
                      {Number(row.credit) > 0 ? formatINR(row.credit) : "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right text-emerald-700">
                      {Number(row.debit) > 0 ? formatINR(row.debit) : "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold">{formatINR(row.running_balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function SupplierDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading supplier ledger...</div>}>
      <SupplierProfileLoader params={params} />
    </React.Suspense>
  );
}
