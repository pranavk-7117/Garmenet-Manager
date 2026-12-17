"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Loader2, ScanBarcode } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useBarcodeScanner, playScanBeep } from "@/hooks/useBarcodeScanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { calculateLineItem, calculateInvoiceTotals } from "@/lib/calculations/invoice";
import { formatINR, getTodayISO } from "@/lib/utilities/format";
import type { BusinessSettings, ProductVariant, Supplier } from "@/types/database";

interface PurchaseRow {
  variant_id: string;
  product_name: string;
  article_number: string;
  category_name: string;
  size: string;
  colour: string;
  quantity: number;
  purchase_rate: number;
  discount_amount: number;
  gst_rate: number;
}

export function PurchaseForm({
  businessId,
  settings,
  suppliers,
  variants,
}: {
  businessId: string;
  settings: BusinessSettings;
  suppliers: Supplier[];
  variants: ProductVariant[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [saving, setSaving] = React.useState(false);

  const [purchaseDate, setPurchaseDate] = React.useState(getTodayISO());
  const [supplierId, setSupplierId] = React.useState(suppliers[0]?.id ?? "");
  const [supplierName, setSupplierName] = React.useState(suppliers[0]?.name ?? "");
  const [supplierInvoiceNo, setSupplierInvoiceNo] = React.useState("");
  const [billDiscount, setBillDiscount] = React.useState("0");
  const [transportCharges, setTransportCharges] = React.useState("0");
  const [otherCharges, setOtherCharges] = React.useState("0");
  const [paymentMethod, setPaymentMethod] = React.useState("credit");
  const [paidAmount, setPaidAmount] = React.useState("0");
  const [remarks, setRemarks] = React.useState("");
  const [scanInput, setScanInput] = React.useState("");

  const [rows, setRows] = React.useState<PurchaseRow[]>([
    {
      variant_id: "",
      product_name: "",
      article_number: "",
      category_name: "",
      size: "",
      colour: "",
      quantity: 1,
      purchase_rate: 0,
      discount_amount: 0,
      gst_rate: settings.gst_enabled ? settings.default_gst_rate : 0,
    },
  ]);

  function handleSupplierChange(id: string) {
    setSupplierId(id);
    const s = suppliers.find((x) => x.id === id);
    if (s) setSupplierName(s.name);
  }

  const handleBarcodeScan = React.useCallback(
    (code: string) => {
      const q = code.trim().toLowerCase();
      if (!q) return;
      const match = variants.find(
        (v) => (v.barcode ?? "").toLowerCase() === q || v.sku.toLowerCase() === q
      );
      if (!match) {
        playScanBeep(false);
        toast(`No garment found for barcode/SKU "${code}"`, "error");
        return;
      }
      playScanBeep(true);
      setRows((prev) => {
        const existingIdx = prev.findIndex((r) => r.variant_id === match.id);
        if (existingIdx !== -1) {
          return prev.map((r, i) =>
            i === existingIdx ? { ...r, quantity: r.quantity + 1 } : r
          );
        }
        const newRow: PurchaseRow = {
          variant_id: match.id,
          product_name: match.products?.name ?? "",
          article_number: match.products?.article_number ?? "",
          category_name: match.products?.categories?.name ?? "",
          size: match.size,
          colour: match.colour,
          quantity: 1,
          purchase_rate: Number(match.purchase_price),
          discount_amount: 0,
          gst_rate: settings.gst_enabled
            ? Number(match.products?.gst_rate ?? settings.default_gst_rate)
            : 0,
        };
        if (prev.length === 1 && !prev[0].variant_id && !prev[0].product_name) {
          return [newRow];
        }
        return [...prev, newRow];
      });
      toast(`Added ${match.products?.name} (${match.size}/${match.colour})`);
    },
    [variants, settings.gst_enabled, settings.default_gst_rate, toast]
  );

  useBarcodeScanner({ onScan: handleBarcodeScan });

  function handleVariantSelect(index: number, variantId: string) {
    const v = variants.find((x) => x.id === variantId);
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        if (!v) return { ...row, variant_id: "" };
        return {
          ...row,
          variant_id: v.id,
          product_name: v.products?.name ?? "",
          article_number: v.products?.article_number ?? "",
          category_name: v.products?.categories?.name ?? "",
          size: v.size,
          colour: v.colour,
          purchase_rate: Number(v.purchase_price),
          gst_rate: settings.gst_enabled
            ? Number(v.products?.gst_rate ?? settings.default_gst_rate)
            : 0,
        };
      })
    );
  }

  function updateRow(index: number, patch: Partial<PurchaseRow>) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  const calculatedRows = rows.map((r) =>
    calculateLineItem({
      quantity: r.quantity,
      unitPrice: r.purchase_rate,
      discountAmount: r.discount_amount,
      gstRate: r.gst_rate,
      gstEnabled: settings.gst_enabled,
      gstMode: "exclusive",
    })
  );

  const totals = calculateInvoiceTotals({
    items: calculatedRows,
    billDiscount: Number(billDiscount) || 0,
    transportCharges: Number(transportCharges) || 0,
    otherCharges: Number(otherCharges) || 0,
    paidAmount: Number(paidAmount) || 0,
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validRows = rows.filter((r) => r.product_name.trim() && r.quantity > 0);
    if (validRows.length === 0) {
      toast("Add at least one garment item", "error");
      return;
    }
    if (!supplierName.trim()) {
      toast("Supplier name is required", "error");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const itemsPayload = validRows.map((r) => {
        const calc = calculateLineItem({
          quantity: r.quantity,
          unitPrice: r.purchase_rate,
          discountAmount: r.discount_amount,
          gstRate: r.gst_rate,
          gstEnabled: settings.gst_enabled,
          gstMode: "exclusive",
        });
        return {
          variant_id: r.variant_id || null,
          product_name: r.product_name,
          article_number: r.article_number || null,
          category_name: r.category_name || null,
          size: r.size || null,
          colour: r.colour || null,
          quantity: r.quantity,
          purchase_rate: r.purchase_rate,
          discount_amount: r.discount_amount,
          gst_rate: r.gst_rate,
          gst_amount: calc.gstAmount,
          line_total: calc.lineTotal,
        };
      });

      const { data: purchaseId, error } = await supabase.rpc("create_purchase_tx", {
        p_business_id: businessId,
        p_purchase_date: purchaseDate,
        p_supplier_id: supplierId || null,
        p_supplier_name: supplierName.trim(),
        p_supplier_invoice_number: supplierInvoiceNo.trim() || null,
        p_discount_amount: Number(billDiscount) || 0,
        p_transport_charges: Number(transportCharges) || 0,
        p_other_charges: Number(otherCharges) || 0,
        p_paid_amount: totals.paidAmount,
        p_payment_method: paymentMethod,
        p_due_date: null,
        p_remarks: remarks.trim() || null,
        p_items: itemsPayload,
      });

      if (error) throw error;
      toast("Purchase recorded & stock updated!");
      router.push(`/purchases/${purchaseId}`);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save purchase", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">New Purchase Bill</h1>
        <p className="text-sm text-slate-500">
          Recording a purchase automatically increases variant stock and updates weighted average cost.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Supplier Details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label required>Purchase Date</Label>
            <Input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
          </div>
          <div>
            <Label required>Supplier</Label>
            <Select value={supplierId} onChange={(e) => handleSupplierChange(e.target.value)}>
              <option value="">Select Supplier</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
            {!supplierId && (
              <Input
                className="mt-1.5"
                placeholder="Or enter supplier name"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
              />
            )}
          </div>
          <div>
            <Label>Supplier Invoice #</Label>
            <Input
              placeholder="e.g., SUP-2026-88"
              value={supplierInvoiceNo}
              onChange={(e) => setSupplierInvoiceNo(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Purchased Garments</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <ScanBarcode className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600" />
              <Input
                data-barcode-input="true"
                placeholder="Scan barcode / SKU..."
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleBarcodeScan(scanInput);
                    setScanInput("");
                  }
                }}
                className="h-9 w-56 pl-8 text-xs"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setRows((p) => [
                  ...p,
                  {
                    variant_id: "",
                    product_name: "",
                    article_number: "",
                    category_name: "",
                    size: "",
                    colour: "",
                    quantity: 1,
                    purchase_rate: 0,
                    discount_amount: 0,
                    gst_rate: settings.gst_enabled ? settings.default_gst_rate : 0,
                  },
                ])
              }
            >
              <Plus className="h-4 w-4" /> Add Item
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {rows.map((row, idx) => (
            <div
              key={idx}
              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-12 items-end"
            >
              <div className="sm:col-span-4">
                <Label>Variant</Label>
                <Select
                  value={row.variant_id}
                  onChange={(e) => handleVariantSelect(idx, e.target.value)}
                >
                  <option value="">-- Choose from Inventory --</option>
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.products?.name} ({v.size}/{v.colour}) · Cur: {v.available_qty}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label>Qty</Label>
                <Input
                  type="number"
                  min={1}
                  value={row.quantity}
                  onChange={(e) => updateRow(idx, { quantity: Number(e.target.value) || 1 })}
                />
              </div>
              <div className="sm:col-span-2">
                <Label>Rate (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={row.purchase_rate}
                  onChange={(e) => updateRow(idx, { purchase_rate: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="sm:col-span-2">
                <Label>GST %</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={row.gst_rate}
                  onChange={(e) => updateRow(idx, { gst_rate: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="sm:col-span-2 flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500">Total</p>
                  <p className="text-sm font-bold">{formatINR(calculatedRows[idx].lineTotal)}</p>
                </div>
                {rows.length > 1 && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="text-red-600"
                    onClick={() => setRows((p) => p.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Charges &amp; Payment</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Transport Charges (₹)</Label>
              <Input
                type="number"
                step="0.01"
                value={transportCharges}
                onChange={(e) => setTransportCharges(e.target.value)}
              />
            </div>
            <div>
              <Label>Other Charges (₹)</Label>
              <Input
                type="number"
                step="0.01"
                value={otherCharges}
                onChange={(e) => setOtherCharges(e.target.value)}
              />
            </div>
            <div>
              <Label>Bill Discount (₹)</Label>
              <Input
                type="number"
                step="0.01"
                value={billDiscount}
                onChange={(e) => setBillDiscount(e.target.value)}
              />
            </div>
            <div>
              <Label>Payment Method</Label>
              <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                <option value="credit">Credit (Pay Later)</option>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label>Paid Amount (₹)</Label>
              <Input
                type="number"
                step="0.01"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Label>Remarks</Label>
              <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Purchase Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span>{formatINR(totals.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">GST</span>
              <span>{formatINR(totals.gstTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Transport &amp; Other Charges</span>
              <span>{formatINR(totals.extraCharges)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2.5 text-lg font-bold">
              <span>Grand Total</span>
              <span className="text-blue-600">{formatINR(totals.totalAmount)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Paid Now</span>
              <span>{formatINR(totals.paidAmount)}</span>
            </div>
            <div className="flex justify-between font-semibold text-red-600">
              <span>Payable Balance</span>
              <span>{formatINR(totals.balanceAmount)}</span>
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={() => router.back()}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Purchase
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
