"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Calendar } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatINR, formatDateIN } from "@/lib/utilities/format";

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
  selectedDate,
  sales,
  recentReturns,
}: {
  businessId: string;
  selectedDate: string;
  sales: SaleWithItems[];
  recentReturns: Array<{
    id: string;
    return_number: string;
    return_date: string;
    total_amount: number;
    refund_method: string;
    reason: string | null;
  }>;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [date, setDate] = React.useState(selectedDate);
  const [activeSale, setActiveSale] = React.useState<SaleWithItems | null>(null);
  const [returnQtyMap, setReturnQtyMap] = React.useState<Record<string, number>>({});
  const [refundMethod, setRefundMethod] = React.useState("cash");
  const [reason, setReason] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  function changeDate(newDate: string) {
    setDate(newDate);
    router.push(`/returns?date=${newDate}`);
  }

  function openBillForReturn(sale: SaleWithItems) {
    setActiveSale(sale);
    const init: Record<string, number> = {};
    sale.sale_items.forEach((i) => {
      init[i.id] = 0;
    });
    setReturnQtyMap(init);
    setRefundMethod(sale.payment_method === "upi" ? "upi" : "cash");
    setReason("");
  }

  const totalRefund = React.useMemo(() => {
    if (!activeSale) return 0;
    return activeSale.sale_items.reduce((sum, item) => {
      const q = returnQtyMap[item.id] ?? 0;
      const actualUnit = item.quantity > 0 ? Number(item.line_total) / item.quantity : Number(item.unit_price);
      return sum + q * actualUnit;
    }, 0);
  }, [activeSale, returnQtyMap]);

  async function submitReturn(e: React.FormEvent) {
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

    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("create_sales_return_tx", {
        p_business_id: businessId,
        p_sale_id: activeSale.id,
        p_customer_id: activeSale.customer_id,
        p_return_date: date,
        p_refund_method: refundMethod,
        p_reason: reason.trim() || "Customer return",
        p_items: itemsToReturn,
      });
      if (error) throw error;
      toast("Return processed & stock restored!");
      setActiveSale(null);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to process return", "error");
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
            Select a bill by date to refund at actual selling price and restore stock automatically.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-slate-500" />
          <Input
            type="date"
            value={date}
            onChange={(e) => changeDate(e.target.value)}
            className="w-44"
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Bills on {formatDateIN(date)}</CardTitle>
          </CardHeader>
          <CardContent>
            {sales.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No active sales bills found for {formatDateIN(date)}.
              </p>
            ) : (
              <div className="space-y-2.5">
                {sales.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
                  >
                    <div>
                      <p className="font-semibold">{s.customer_name}</p>
                      <p className="text-xs text-slate-500">
                        {s.invoice_number} · {s.sale_items.length} item(s) · {s.payment_method.toUpperCase()}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold">{formatINR(s.total_amount, false)}</span>
                      <Button size="sm" variant="outline" onClick={() => openBillForReturn(s)}>
                        <RotateCcw className="h-3.5 w-3.5" /> Return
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
        title={`Return Items — ${activeSale?.invoice_number ?? ""}`}
        description="Refund is calculated using the actual net selling price after any discount."
        maxWidth="max-w-xl"
      >
        <form onSubmit={submitReturn} className="space-y-4">
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {activeSale?.sale_items.map((item) => {
              const actualUnit =
                item.quantity > 0 ? Number(item.line_total) / item.quantity : Number(item.unit_price);
              return (
                <div key={item.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <div>
                    <p className="font-medium">{item.product_name}</p>
                    <p className="text-xs text-slate-500">
                      {[item.size, item.colour].filter(Boolean).join(" / ")} · Bought: {item.quantity} · Actual Price: {formatINR(actualUnit, false)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">Return Qty:</span>
                    <Input
                      type="number"
                      min={0}
                      max={item.quantity}
                      value={returnQtyMap[item.id] ?? 0}
                      onChange={(e) =>
                        setReturnQtyMap((p) => ({
                          ...p,
                          [item.id]: Math.max(0, Math.min(item.quantity, Number(e.target.value) || 0)),
                        }))
                      }
                      className="h-8 w-20 text-center"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Refund Method</Label>
              <Select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)}>
                <option value="cash">Cash Refund</option>
                <option value="upi">UPI Refund</option>
                <option value="credit_note">Exchange / Credit Note</option>
              </Select>
            </div>
            <div>
              <Label>Reason</Label>
              <Input
                placeholder="e.g., Size exchange, Defect"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3 font-semibold">
            <span>Total Refund / Credit Value</span>
            <span className="text-lg text-red-600">{formatINR(totalRefund, false)}</span>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setActiveSale(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Processing..." : "Process Return & Restore Stock"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
