import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR, formatDateIN } from "@/lib/utilities/format";
import { PrintButton } from "@/components/invoices/PrintButton";

async function CustomerProfileLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const [{ data: customer }, { data: ledger }, { data: sales }] = await Promise.all([
    supabase
      .from("customers")
      .select("*")
      .eq("id", id)
      .eq("business_id", ctx.businessId)
      .maybeSingle(),
    supabase
      .from("ledger_entries")
      .select("*")
      .eq("customer_id", id)
      .eq("business_id", ctx.businessId)
      .order("entry_date", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("sales")
      .select("id, invoice_number, sale_date, total_amount, paid_amount, balance_amount, payment_status")
      .eq("customer_id", id)
      .eq("business_id", ctx.businessId)
      .eq("status", "active")
      .order("sale_date", { ascending: false })
      .limit(20),
  ]);

  if (!customer) notFound();

  const rowsWithBalance = (ledger ?? []).reduce<
    Array<(typeof ledger extends (infer U)[] | null ? U : never) & { running_balance: number }>
  >((acc, e) => {
    const prev = acc.length > 0 ? acc[acc.length - 1].running_balance : Number(customer.opening_balance);
    acc.push({ ...e, running_balance: prev + Number(e.debit) - Number(e.credit) });
    return acc;
  }, []);
  const running =
    rowsWithBalance.length > 0
      ? rowsWithBalance[rowsWithBalance.length - 1].running_balance
      : Number(customer.opening_balance);

  const totalPurchases = (sales ?? []).reduce((s, r) => s + Number(r.total_amount), 0);
  const totalPayments = (ledger ?? [])
    .filter((l) => l.entry_type === "payment_in")
    .reduce((s, l) => s + Number(l.credit), 0);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/customers" className="rounded-lg p-2 hover:bg-slate-100">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold">{customer.name}</h1>
            <p className="text-sm text-slate-500">
              {customer.mobile ?? "No mobile"} {customer.gstin ? `· GSTIN: ${customer.gstin}` : ""}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/payments?action=receive&customerId=${customer.id}`}
            className="inline-flex h-9 items-center rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Receive Payment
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
            <p className="text-xs text-slate-500">Total Payments Received</p>
            <p className="mt-1 text-xl font-bold text-emerald-600">{formatINR(totalPayments)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Outstanding Balance</p>
            <p className="mt-1 text-xl font-bold text-blue-600">{formatINR(running)}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Customer Ledger</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Particulars</th>
                  <th className="px-3 py-2.5 text-right">Debit (₹)</th>
                  <th className="px-3 py-2.5 text-right">Credit (₹)</th>
                  <th className="px-3 py-2.5 text-right">Balance (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-3 py-2.5">-</td>
                  <td className="px-3 py-2.5 font-medium">Opening Balance</td>
                  <td className="px-3 py-2.5 text-right">{formatINR(customer.opening_balance)}</td>
                  <td className="px-3 py-2.5 text-right">-</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{formatINR(customer.opening_balance)}</td>
                </tr>
                {rowsWithBalance.map((row) => (
                  <tr key={row.id}>
                    <td className="px-3 py-2.5">{formatDateIN(row.entry_date)}</td>
                    <td className="px-3 py-2.5">{row.description}</td>
                    <td className="px-3 py-2.5 text-right">
                      {Number(row.debit) > 0 ? formatINR(row.debit) : "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right text-emerald-700">
                      {Number(row.credit) > 0 ? formatINR(row.credit) : "-"}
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

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading customer ledger...</div>}>
      <CustomerProfileLoader params={params} />
    </React.Suspense>
  );
}
