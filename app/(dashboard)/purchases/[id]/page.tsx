import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { PaymentStatusBadge } from "@/components/ui/badge";
import { PrintButton } from "@/components/invoices/PrintButton";
import { formatINR, formatDateIN } from "@/lib/utilities/format";

async function PurchaseDetailLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const [{ data: purchase }, { data: items }] = await Promise.all([
    supabase
      .from("purchases")
      .select("*")
      .eq("id", id)
      .eq("business_id", ctx.businessId)
      .maybeSingle(),
    supabase.from("purchase_items").select("*").eq("purchase_id", id),
  ]);

  if (!purchase) notFound();

  return (
    <div className="space-y-6">
      <div className="no-print flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/purchases" className="rounded-lg p-2 hover:bg-slate-100">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">{purchase.purchase_number}</h1>
              <PaymentStatusBadge status={purchase.payment_status} />
            </div>
            <p className="text-sm text-slate-500">Date: {formatDateIN(purchase.purchase_date)}</p>
          </div>
        </div>
        <PrintButton label="Print Purchase Bill" />
      </div>

      <div className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
        <div className="flex justify-between border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">Supplier</p>
            <h2 className="text-lg font-bold">{purchase.supplier_name}</h2>
            {purchase.supplier_invoice_number && (
              <p className="text-sm text-slate-600">Supplier Bill #: {purchase.supplier_invoice_number}</p>
            )}
          </div>
          <div className="text-right">
            <p className="font-bold">{purchase.purchase_number}</p>
            <p className="text-sm text-slate-600">{formatDateIN(purchase.purchase_date)}</p>
          </div>
        </div>

        <table className="mt-4 w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2">Garment</th>
              <th className="py-2 text-right">Qty</th>
              <th className="py-2 text-right">Rate</th>
              <th className="py-2 text-right">GST</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(items ?? []).map((item) => (
              <tr key={item.id}>
                <td className="py-2.5">
                  <p className="font-medium">{item.product_name}</p>
                  <p className="text-xs text-slate-500">
                    {[item.size, item.colour].filter(Boolean).join(" / ")}
                  </p>
                </td>
                <td className="py-2.5 text-right">{item.quantity}</td>
                <td className="py-2.5 text-right">{formatINR(item.purchase_rate)}</td>
                <td className="py-2.5 text-right">{formatINR(item.gst_amount)}</td>
                <td className="py-2.5 text-right font-medium">{formatINR(item.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-6 flex justify-end border-t border-slate-200 pt-4">
          <div className="w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span>{formatINR(purchase.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">GST</span>
              <span>{formatINR(purchase.gst_amount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Transport &amp; Other</span>
              <span>{formatINR(Number(purchase.transport_charges) + Number(purchase.other_charges))}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold">
              <span>Total</span>
              <span>{formatINR(purchase.total_amount)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Paid</span>
              <span>{formatINR(purchase.paid_amount)}</span>
            </div>
            <div className="flex justify-between font-semibold text-red-600">
              <span>Balance</span>
              <span>{formatINR(purchase.balance_amount)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PurchaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading purchase...</div>}>
      <PurchaseDetailLoader params={params} />
    </React.Suspense>
  );
}
