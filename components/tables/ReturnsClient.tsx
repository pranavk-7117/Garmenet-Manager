"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Calendar, ScanBarcode, ArrowLeftRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { playScanBeep } from "@/hooks/useBarcodeScanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatINR, formatDateIN, getTodayISO } from "@/lib/utilities/format";
import type { ProductVariant } from "@/types/database";

interface SaleItemRow {
  id: string;
  variant_id: string | null;
  product_name: string;
  size: string | null;
  colour: string | null;
  quantity: number;
  unit_price: number;
  discount_amount: number;
  line_total: number;
}

interface SaleWithItems {
  id: string;
  invoice_number: string;
  sale_date: string;
  customer_id: string | null;
  customer_name: string;
  total_amount: number;
  payment_method: string;
  sale_items: SaleItemRow[];
}

export function ReturnsClient({
  businessId,
  fromDate,
  toDate,
  sales,
  recentReturns,
  variants,
}: {
  businessId: string;
  fromDate: string;
  toDate: string;
  sales: SaleWithItems[];
  recentReturns: Array<{
    id: string;
    return_number: string;
    return_date: string;
    total_amount: number;
    refund_method: string;
    reason: string | null;
  }>;
  variants: ProductVariant[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [from, setFrom] = React.useState(fromDate);
  const [to, setTo] = React.useState(toDate);
  const [activeSale, setActiveSale] = React.useState<SaleWithItems | null>(null);
  const [returnQtyMap, setReturnQtyMap] = React.useState<Record<string, number>>({});
  const [mode, setMode] = React.useState<"refund" | "exchange">("refund");
  const [refundMethod, setRefundMethod] = React.useState<"cash" | "upi">("cash");
  const [reason, setReason] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  // Exchange state
  const [exScan, setExScan] = React.useState("");
  const [exVariant, setExVariant] = React.useState<ProductVariant | null>(null);
  const [exFinalPrice, setExFinalPrice] = React.useState("");

  function applyRange(e: React.FormEvent) {
    e.preventDefault();
    router.push(`/returns?from=${from}&to=${to}`);
  }

  function openBillForReturn(sale: SaleWithItems) {
    setActiveSale(sale);
    const init: Record<string, number> = {};
    sale.sale_items.forEach((i) => {
      init[i.id] = 0;
    });
    setReturnQtyMap(init);
    setMode("refund");
    setRefundMethod(sale.payment_method === "upi" ? "upi" : "cash");
    setReason("");
    setExScan("");
    setExVariant(null);
    setExFinalPrice("");
  }

  function handleExchangeScan(code: string) {
    const q = code.trim().toLowerCase();
    if (!q) return;
    const match = variants.find(
      (v) => (v.barcode ?? "").toLowerCase() === q || v.sku.toLowerCase() === q
    );
    if (!match) {
      playScanBeep(false);
      toast(`No garment found for "${code}"`, "error");
      return;
    }
    playScanBeep(true);
    setExVariant(match);
    setExFinalPrice(String(Number(match.selling_price)));
    setExScan("");
  }

  const totalReturnValue = React.useMemo(() => {
    if (!activeSale) return 0;
    return activeSale.sale_items.reduce((sum, item) => {
      const q = returnQtyMap[item.id] ?? 0;
      const actualUnit = item.quantity > 0 ? Number(item.line_total) / item.quantity : Number(item.unit_price);
      return sum + q * actualUnit;
    }, 0);
  }, [activeSale, returnQtyMap]);

  const exchangeDiff = (Number(exFinalPrice) || 0) - totalReturnValue;

  async function submitReturnOrExchange(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSale) return;
    const itemsToReturn = activeSale.sale_items
      .filter((item) => (returnQtyMap[item.id] ?? 0) > 0)
      .map((item) => {
        const qty = Math.min(item.quantity, returnQtyMap[item.id] ?? 0);
        const actualUnit = item.quantity > 0 ? Number(item.line_total) / item.quantity : Number(item.unit_price);
        return {
          variant_id: item.variant_id,
          product_name: item.product_name,
          size: item.size,
          colour: item.colour,
          quantity: qty,
          unit_price: Math.round(actualUnit * 100) / 100,
          line_total: Math.round(qty * actualUnit * 100) / 100,
        };
      });

    if (itemsToReturn.length === 0) {
      toast("Select at least 1 item quantity to return", "error");
      return;
    }

    if (mode === "exchange" && !exVariant) {
      toast("Scan or select the new garment for exchange", "error");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const today = getTodayISO();

      // 1. Record the return and restore returned stock
      const { error: retErr } = await supabase.rpc("create_sales_return_tx", {
        p_business_id: businessId,
        p_sale_id: activeSale.id,
        p_customer_id: activeSale.customer_id,
        p_return_date: today,
        p_refund_method: mode === "exchange" ? "credit_note" : refundMethod,
        p_reason: reason.trim() || (mode === "exchange" ? "Exchange" : "Customer return"),
        p_items: itemsToReturn,
      });
      if (retErr) throw retErr;

      // 2. If exchange, record the new garment sale and deduct its stock
      if (mode === "exchange" && exVariant) {
        const newPrice = Math.max(0, Number(exFinalPrice) || 0);
        const { error: saleErr } = await supabase.rpc("create_sale_tx", {
          p_business_id: businessId,
          p_sale_date: today,
          p_sale_type: "retail",
          p_customer_id: activeSale.customer_id,
          p_customer_name: activeSale.customer_name || "Walk-in Customer",
          p_customer_mobile: null,
          p_discount_amount: 0,
          p_paid_amount: newPrice,
          p_payment_method: refundMethod,
          p_due_date: null,
          p_remarks: `Exchange against ${activeSale.invoice_number}`,
          p_items: [
            {
              variant_id: exVariant.id,
              product_name: exVariant.products?.name ?? "Garment",
              article_number: exVariant.products?.article_number ?? null,
              category_name: exVariant.products?.categories?.name ?? null,
              size: exVariant.size,
              colour: exVariant.colour,
              hsn_code: null,
              quantity: 1,
              unit_price: Number(exVariant.selling_price),
              discount_amount: Math.max(0, Number(exVariant.selling_price) - newPrice),
              gst_rate: 0,
              gst_amount: 0,
              line_total: newPrice,
            },
          ],
        });
        if (saleErr) throw saleErr;
      }

      toast(mode === "exchange" ? "Exchange completed & stock updated!" : "Return processed & stock restored!");
      setActiveSale(null);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to process", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Returns &amp; Exchanges</h1>
          <p className="text-sm text-slate-500">
            Select a date range, pick a bill, and process a refund or garment exchange.
          </p>
        </div>
        <form onSubmit={applyRange} className="flex flex-wrap items-center gap-2">
          <Calendar className="h-4 w-4 text-slate-500" />
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-36" />
          <span className="text-xs text-slate-500">to</span>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-36" />
          <Button type="submit" size="sm" variant="outline">Show</Button>
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              Sales ({formatDateIN(fromDate)} – {formatDateIN(toDate)})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {sales.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No active sales bills found in this date range.
              </p>
            ) : (
              <div className="space-y-2.5">
                {sales.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
                  >
                    <div>
                      <p className="font-semibold">
                        {s.invoice_number} · {formatDateIN(s.sale_date)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {s.sale_items.map((i) => `${i.product_name} ×${i.quantity}`).join(", ")} · {s.payment_method.toUpperCase()}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold">{formatINR(s.total_amount, false)}</span>
                      <Button size="sm" variant="outline" onClick={() => openBillForReturn(s)}>
                        <RotateCcw className="h-3.5 w-3.5" /> Return / Exchange
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Returns History</CardTitle>
          </CardHeader>
          <CardContent>
            {recentReturns.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No returns recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {recentReturns.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm"
                  >
                    <div>
                      <p className="font-mono text-xs font-semibold">{r.return_number}</p>
                      <p className="text-xs text-slate-500">
                        {formatDateIN(r.return_date)} · {r.reason || "Return"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-red-600">{formatINR(r.total_amount, false)}</p>
                      <p className="text-[11px] uppercase text-slate-500">{r.refund_method}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={!!activeSale}
        onClose={() => setActiveSale(null)}
        title={`Return / Exchange — ${activeSale?.invoice_number ?? ""}`}
        maxWidth="max-w-xl"
      >
        <form onSubmit={submitReturnOrExchange} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode("refund")}
              className={`rounded-md py-2 text-xs font-semibold cursor-pointer ${
                mode === "refund" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
              }`}
            >
              <RotateCcw className="inline h-3.5 w-3.5 mr-1" /> Return / Refund
            </button>
            <button
              type="button"
              onClick={() => setMode("exchange")}
              className={`rounded-md py-2 text-xs font-semibold cursor-pointer ${
                mode === "exchange" ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600"
              }`}
            >
              <ArrowLeftRight className="inline h-3.5 w-3.5 mr-1" /> Exchange Product
            </button>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {activeSale?.sale_items.map((item) => {
              const actualUnit =
                item.quantity > 0 ? Number(item.line_total) / item.quantity : Number(item.unit_price);
              const retQty = returnQtyMap[item.id] ?? 0;
              return (
                <div
                  key={item.id}
                  className={`flex flex-wrap items-center justify-between gap-3 p-3 text-sm transition-colors ${
                    retQty > 0 ? "bg-blue-50/60" : ""
                  }`}
                >
                  <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={retQty > 0}
                      onChange={(e) =>
                        setReturnQtyMap((p) => ({
                          ...p,
                          [item.id]: e.target.checked ? item.quantity : 0,
                        }))
                      }
                      className="mt-1 h-4 w-4 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">{item.product_name}</p>
                      <p className="text-xs text-slate-600">
                        {[item.size, item.colour].filter(Boolean).join(" / ")} ·{" "}
                        <span className="font-semibold text-slate-800">
                          Bought: {item.quantity}
                        </span>{" "}
                        · Paid: {formatINR(actualUnit, false)}
                      </p>
                    </div>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={retQty <= 0}
                      onClick={() =>
                        setReturnQtyMap((p) => ({
                          ...p,
                          [item.id]: Math.max(0, retQty - 1),
                        }))
                      }
                      className="h-8 w-8 p-0"
                    >
                      -
                    </Button>
                    <span className="w-8 text-center font-bold text-slate-900">{retQty}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={retQty >= item.quantity}
                      onClick={() =>
                        setReturnQtyMap((p) => ({
                          ...p,
                          [item.id]: Math.min(item.quantity, retQty + 1),
                        }))
                      }
                      className="h-8 w-8 p-0"
                    >
                      +
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {mode === "exchange" && (
            <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3">
              <Label>Scan New Exchange Product Barcode</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <ScanBarcode className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600" />
                  <Input
                    data-barcode-input="true"
                    placeholder="Scan new product barcode..."
                    value={exScan}
                    onChange={(e) => setExScan(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleExchangeScan(exScan);
                      }
                    }}
                    className="pl-8 bg-white"
                  />
                </div>
                <Select
                  value={exVariant?.id ?? ""}
                  onChange={(e) => {
                    const v = variants.find((x) => x.id === e.target.value) ?? null;
                    setExVariant(v);
                    if (v) setExFinalPrice(String(Number(v.selling_price)));
                  }}
                  className="w-52 bg-white"
                >
                  <option value="">Or pick garment...</option>
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.products?.name} ({v.size}/{v.colour})
                    </option>
                  ))}
                </Select>
              </div>
              {exVariant && (
                <div className="grid gap-3 sm:grid-cols-2 items-center">
                  <div className="text-xs">
                    <p className="font-semibold text-slate-900">{exVariant.products?.name}</p>
                    <p className="text-slate-600">
                      {exVariant.size}/{exVariant.colour} · Label: {formatINR(exVariant.selling_price, false)}
                    </p>
                  </div>
                  <div>
                    <Label>New Product Final Price (₹)</Label>
                    <Input
                      type="number"
                      value={exFinalPrice}
                      onChange={(e) => setExFinalPrice(e.target.value)}
                      className="bg-white font-bold"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Settled By</Label>
              <Select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as "cash" | "upi")}
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
              </Select>
            </div>
            <div>
              <Label>Reason (Optional)</Label>
              <Input
                placeholder="e.g., Size issue"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3 font-semibold">
            {mode === "refund" ? (
              <>
                <span>Refund Amount</span>
                <span className="text-lg text-red-600">{formatINR(totalReturnValue, false)}</span>
              </>
            ) : (
              <>
                <span>
                  {exchangeDiff > 0
                    ? "Customer Pays Difference"
                    : exchangeDiff < 0
                    ? "Refund Difference to Customer"
                    : "Even Exchange (₹0)"}
                </span>
                <span className={`text-lg ${exchangeDiff >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                  {formatINR(Math.abs(exchangeDiff), false)}
                </span>
              </>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setActiveSale(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Processing..." : mode === "exchange" ? "Complete Exchange" : "Confirm Return"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
