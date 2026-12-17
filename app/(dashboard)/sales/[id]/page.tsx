import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { PaymentStatusBadge } from "@/components/ui/badge";
import { PrintButton } from "@/components/invoices/PrintButton";
import { formatINR, formatDateIN, buildWhatsAppShareUrl } from "@/lib/utilities/format";

async function SaleDetailLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();

  const [{ data: sale }, { data: items }] = await Promise.all([
    supabase
      .from("sales")
      .select("*")
      .eq("id", id)
      .eq("business_id", ctx.businessId)
      .maybeSingle(),
    supabase.from("sale_items").select("*").eq("sale_id", id),
  ]);

  if (!sale) notFound();

  const waUrl = buildWhatsAppShareUrl({
    phone: sale.customer_mobile,
    businessName: ctx.business.name,
    invoiceNumber: sale.invoice_number,
    customerName: sale.customer_name,
    totalAmount: Number(sale.total_amount),
    balanceAmount: Number(sale.balance_amount),
  });

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/sales" className="rounded-lg p-2 hover:bg-slate-100">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">{sale.invoice_number}</h1>
              <PaymentStatusBadge status={sale.payment_status} />
            </div>
            <p className="text-sm text-slate-500">Date: {formatDateIN(sale.sale_date)}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" /> Share on WhatsApp
          </a>
          <PrintButton label="Print Invoice (A4)" />
        </div>
      </div>

      {/* Printable Invoice Sheet */}
      <div className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{ctx.business.name}</h2>
            {ctx.business.address && <p className="text-sm text-slate-600">{ctx.business.address}</p>}
            {(ctx.business.city || ctx.business.state) && (
              <p className="text-sm text-slate-600">
                {[ctx.business.city, ctx.business.state].filter(Boolean).join(", ")}
              </p>
            )}
            {ctx.business.phone && <p className="text-sm text-slate-600">Phone: {ctx.business.phone}</p>}
            {ctx.business.gstin && (
              <p className="text-sm font-medium text-slate-700">GSTIN: {ctx.business.gstin}</p>
            )}
          </div>
          <div className="sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {ctx.settings.gst_enabled ? "Tax Invoice" : "Sale Bill"}
            </p>
            <p className="mt-1 text-lg font-bold text-slate-900">{sale.invoice_number}</p>
            <p className="text-sm text-slate-600">Date: {formatDateIN(sale.sale_date)}</p>
            <p className="text-xs capitalize text-slate-500">Type: {sale.sale_type}</p>
          </div>
        </div>

        <div className="my-5 rounded-lg bg-slate-50 p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Bill To</p>
          <p className="mt-1 font-semibold text-slate-900">{sale.customer_name}</p>
          {sale.customer_mobile && <p className="text-sm text-slate-600">Mobile: {sale.customer_mobile}</p>}
        </div>

        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="py-2">#</th>
              <th className="py-2">Garment / Description</th>
              <th className="py-2 text-right">Qty</th>
              <th className="py-2 text-right">Rate</th>
              {ctx.settings.gst_enabled && <th className="py-2 text-right">GST</th>}
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(items ?? []).map((item, idx) => (
              <tr key={item.id}>
                <td className="py-2.5 text-slate-500">{idx + 1}</td>
                <td className="py-2.5">
                  <p className="font-medium text-slate-900">{item.product_name}</p>
                  <p className="text-xs text-slate-500">
                    {[item.size, item.colour, item.hsn_code ? `HSN: ${item.hsn_code}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </td>
                <td className="py-2.5 text-right">{item.quantity}</td>
                <td className="py-2.5 text-right">{formatINR(item.unit_price)}</td>
                {ctx.settings.gst_enabled && (
                  <td className="py-2.5 text-right">
                    {formatINR(item.gst_amount)} ({item.gst_rate}%)
                  </td>
                )}
                <td className="py-2.5 text-right font-medium">{formatINR(item.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-6 flex justify-end border-t border-slate-200 pt-4">
          <div className="w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span>{formatINR(sale.subtotal)}</span>
            </div>
            {ctx.settings.gst_enabled && (
              <div className="flex justify-between">
                <span className="text-slate-600">Total GST</span>
                <span>{formatINR(sale.gst_amount)}</span>
              </div>
            )}
            {Number(sale.discount_amount) > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Discount</span>
                <span>-{formatINR(sale.discount_amount)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold">
              <span>Grand Total</span>
              <span>{formatINR(sale.total_amount)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Paid ({sale.payment_method})</span>
              <span>{formatINR(sale.paid_amount)}</span>
            </div>
            <div className="flex justify-between font-semibold text-red-600">
              <span>Balance Due</span>
              <span>{formatINR(sale.balance_amount)}</span>
            </div>
          </div>
        </div>

        {ctx.settings.invoice_terms && (
          <div className="mt-8 border-t border-slate-100 pt-4 text-xs text-slate-500">
            <p className="font-semibold">Terms &amp; Conditions:</p>
            <p>{ctx.settings.invoice_terms}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading invoice...</div>}>
      <SaleDetailLoader params={params} />
    </React.Suspense>
  );
}
