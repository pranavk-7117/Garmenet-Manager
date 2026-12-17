"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, UserPlus, Loader2, ScanBarcode, CheckCircle2, Banknote, Smartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useBarcodeScanner, playScanBeep } from "@/hooks/useBarcodeScanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import {
  calculateLineItem,
  calculateInvoiceTotals,
  distributeDiscountProportionally,
  type GstPricingMode,
} from "@/lib/calculations/invoice";
import { formatINR, getTodayISO } from "@/lib/utilities/format";
import type { BusinessSettings, Customer, ProductVariant } from "@/types/database";

interface SaleRow {
  variant_id: string;
  product_name: string;
  article_number: string;
  category_name: string;
  size: string;
  colour: string;
  hsn_code: string;
  quantity: number;
  unit_price: number;
  discount_amount: number;
  gst_rate: number;
}

interface SaleFormProps {
  businessId: string;
  settings: BusinessSettings;
  customers: Customer[];
  variants: ProductVariant[];
  duplicateSale?: {
    sale_type: "retail" | "wholesale";
    customer_id: string | null;
    customer_name: string;
    customer_mobile: string | null;
    discount_amount: number;
    payment_method: string;
    remarks: string | null;
    items: SaleRow[];
  } | null;
}

export function SaleForm({
  businessId,
  settings,
  customers: initialCustomers,
  variants,
  duplicateSale,
}: SaleFormProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [customers, setCustomers] = React.useState<Customer[]>(initialCustomers);
  const [saving, setSaving] = React.useState(false);

  const walkIn = customers.find((c) => c.is_walk_in) ?? customers[0];

  const [saleDate, setSaleDate] = React.useState(getTodayISO());
  const [saleType, setSaleType] = React.useState<"retail" | "wholesale">(
    duplicateSale?.sale_type ?? "retail"
  );
  const [customerId, setCustomerId] = React.useState(
    duplicateSale?.customer_id ?? walkIn?.id ?? ""
  );
  const [customerName, setCustomerName] = React.useState(
    duplicateSale?.customer_name ?? walkIn?.name ?? "Walk-in Customer"
  );
  const [customerMobile, setCustomerMobile] = React.useState(
    duplicateSale?.customer_mobile ?? walkIn?.mobile ?? ""
  );
  const [billDiscount, setBillDiscount] = React.useState(
    String(duplicateSale?.discount_amount ?? 0)
  );
  const [paymentMethod, setPaymentMethod] = React.useState(
    duplicateSale?.payment_method ?? "cash"
  );
  const [paidAmount, setPaidAmount] = React.useState("");
  const [paidTouched, setPaidTouched] = React.useState(false);
  const [remarks, setRemarks] = React.useState(duplicateSale?.remarks ?? "");

  const [rows, setRows] = React.useState<SaleRow[]>(
    duplicateSale?.items && duplicateSale.items.length > 0
      ? duplicateSale.items
      : [
          {
            variant_id: "",
            product_name: "",
            article_number: "",
            category_name: "",
            size: "",
            colour: "",
            hsn_code: "",
            quantity: 1,
            unit_price: 0,
            discount_amount: 0,
            gst_rate: settings.gst_enabled ? settings.default_gst_rate : 0,
          },
        ]
  );

  // Quick Add Customer Modal
  const [custModalOpen, setCustModalOpen] = React.useState(false);
  const [newCustName, setNewCustName] = React.useState("");
  const [newCustMobile, setNewCustMobile] = React.useState("");
  const [scanInput, setScanInput] = React.useState("");

  // Fast POS Mode & Checkout Pop-up
  const [posMode, setPosMode] = React.useState<"fast" | "detailed">(
    duplicateSale ? "detailed" : "fast"
  );
  const [checkoutOpen, setCheckoutOpen] = React.useState(false);
  const [finalPriceInput, setFinalPriceInput] = React.useState("");
  const [fastPayMethod, setFastPayMethod] = React.useState<"cash" | "upi">("cash");
  const scanRef = React.useRef<HTMLInputElement>(null);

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
        const newRow: SaleRow = {
          variant_id: match.id,
          product_name: match.products?.name ?? "",
          article_number: match.products?.article_number ?? "",
          category_name: match.products?.categories?.name ?? "",
          size: match.size,
          colour: match.colour,
          hsn_code: match.products?.hsn_code ?? "",
          quantity: 1,
          unit_price: Number(match.selling_price),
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

  useBarcodeScanner({ onScan: handleBarcodeScan, enabled: !custModalOpen && !checkoutOpen });

  function openCheckoutPopup() {
    const validRows = rows.filter((r) => r.product_name.trim() && r.quantity > 0);
    if (validRows.length === 0) {
      toast("Scan or add at least one garment first", "error");
      return;
    }
    const printedTotal = validRows.reduce((s, r) => s + r.quantity * r.unit_price, 0);
    setFinalPriceInput(String(Math.round(printedTotal * 100) / 100));
    setFastPayMethod("cash");
    setCheckoutOpen(true);
  }

  async function handleFastCheckoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validRows = rows.filter((r) => r.product_name.trim() && r.quantity > 0);
    if (validRows.length === 0) return;

    const finalAmt = Math.max(0, Number(finalPriceInput) || 0);
    const distributed = distributeDiscountProportionally(
      validRows.map((r) => ({ quantity: r.quantity, unitPrice: r.unit_price })),
      finalAmt
    );

    setSaving(true);
    try {
      const supabase = createClient();
      const itemsPayload = validRows.map((r, idx) => {
        const dist = distributed[idx];
        return {
          variant_id: r.variant_id || null,
          product_name: r.product_name,
          article_number: r.article_number || null,
          category_name: r.category_name || null,
          size: r.size || null,
          colour: r.colour || null,
          hsn_code: r.hsn_code || null,
          quantity: r.quantity,
          unit_price: r.unit_price,
          discount_amount: dist.discountAmount,
          gst_rate: 0,
          gst_amount: 0,
          line_total: dist.finalLineTotal,
        };
      });

      const { error } = await supabase.rpc("create_sale_tx", {
        p_business_id: businessId,
        p_sale_date: saleDate,
        p_sale_type: "retail",
        p_customer_id: customerId || null,
        p_customer_name: customerName.trim() || "Walk-in Customer",
        p_customer_mobile: customerMobile.trim() || null,
        p_discount_amount: 0,
        p_paid_amount: finalAmt,
        p_payment_method: fastPayMethod,
        p_due_date: null,
        p_remarks: "Fast POS Sale",
        p_items: itemsPayload,
      });

      if (error) throw error;
      toast(`Bill saved (${fastPayMethod.toUpperCase()}) — ${formatINR(finalAmt, false)}`);
      setCheckoutOpen(false);
      setRows([
        {
          variant_id: "",
          product_name: "",
          article_number: "",
          category_name: "",
          size: "",
          colour: "",
          hsn_code: "",
          quantity: 1,
          unit_price: 0,
          discount_amount: 0,
          gst_rate: settings.gst_enabled ? settings.default_gst_rate : 0,
        },
      ]);
      setScanInput("");
      router.refresh();
      setTimeout(() => scanRef.current?.focus(), 50);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save bill", "error");
    } finally {
      setSaving(false);
    }
  }

  function handleCustomerChange(id: string) {
    setCustomerId(id);
    const c = customers.find((x) => x.id === id);
    if (c) {
      setCustomerName(c.name);
      setCustomerMobile(c.mobile ?? "");
    }
  }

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
          hsn_code: v.products?.hsn_code ?? "",
          unit_price: Number(v.selling_price),
          gst_rate: settings.gst_enabled
            ? Number(v.products?.gst_rate ?? settings.default_gst_rate)
            : 0,
        };
      })
    );
  }

  function updateRow(index: number, patch: Partial<SaleRow>) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function addRow() {
    setRows((prev) => [
      ...prev,
      {
        variant_id: "",
        product_name: "",
        article_number: "",
        category_name: "",
        size: "",
        colour: "",
        hsn_code: "",
        quantity: 1,
        unit_price: 0,
        discount_amount: 0,
        gst_rate: settings.gst_enabled ? settings.default_gst_rate : 0,
      },
    ]);
  }

  function removeRow(index: number) {
    if (rows.length === 1) return;
    setRows((prev) => prev.filter((_, i) => i !== index));
  }

  const calculatedRows = rows.map((r) =>
    calculateLineItem({
      quantity: r.quantity,
      unitPrice: r.unit_price,
      discountAmount: r.discount_amount,
      gstRate: r.gst_rate,
      gstEnabled: settings.gst_enabled,
      gstMode: settings.gst_pricing_mode as GstPricingMode,
    })
  );

  const effectivePaid = paidTouched
    ? Number(paidAmount) || 0
    : paymentMethod === "credit"
    ? 0
    : calculateInvoiceTotals({
        items: calculatedRows,
        billDiscount: Number(billDiscount) || 0,
      }).totalAmount;

  const totals = calculateInvoiceTotals({
    items: calculatedRows,
    billDiscount: Number(billDiscount) || 0,
    paidAmount: effectivePaid,
  });

  async function handleQuickAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!newCustName.trim()) return;
    const supabase = createClient();
    const { data, error } = await supabase
      .from("customers")
      .insert({
        business_id: businessId,
        name: newCustName.trim(),
        mobile: newCustMobile.trim() || null,
      })
      .select("*")
      .single();
    if (error) {
      toast(error.message, "error");
      return;
    }
    const created = data as Customer;
    setCustomers((prev) => [...prev, created]);
    setCustomerId(created.id);
    setCustomerName(created.name);
    setCustomerMobile(created.mobile ?? "");
    setNewCustName("");
    setNewCustMobile("");
    setCustModalOpen(false);
    toast("Customer added");
  }

  async function handleSubmit(addAnother = false) {
    const validRows = rows.filter((r) => r.product_name.trim() && r.quantity > 0);
    if (validRows.length === 0) {
      toast("Add at least one garment item", "error");
      return;
    }
    if (!customerName.trim()) {
      toast("Customer name is required", "error");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const itemsPayload = validRows.map((r) => {
        const calc = calculateLineItem({
          quantity: r.quantity,
          unitPrice: r.unit_price,
          discountAmount: r.discount_amount,
          gstRate: r.gst_rate,
          gstEnabled: settings.gst_enabled,
          gstMode: settings.gst_pricing_mode as GstPricingMode,
        });
        return {
          variant_id: r.variant_id || null,
          product_name: r.product_name,
          article_number: r.article_number || null,
          category_name: r.category_name || null,
          size: r.size || null,
          colour: r.colour || null,
          hsn_code: r.hsn_code || null,
          quantity: r.quantity,
          unit_price: r.unit_price,
          discount_amount: r.discount_amount,
          gst_rate: r.gst_rate,
          gst_amount: calc.gstAmount,
          line_total: calc.lineTotal,
        };
      });

      const { data: saleId, error } = await supabase.rpc("create_sale_tx", {
        p_business_id: businessId,
        p_sale_date: saleDate,
        p_sale_type: saleType,
        p_customer_id: customerId || null,
        p_customer_name: customerName.trim(),
        p_customer_mobile: customerMobile.trim() || null,
        p_discount_amount: Number(billDiscount) || 0,
        p_paid_amount: totals.paidAmount,
        p_payment_method: paymentMethod,
        p_due_date: null,
        p_remarks: remarks.trim() || null,
        p_items: itemsPayload,
      });

      if (error) throw error;
      toast("Sale invoice saved!");
      if (addAnother) {
        setRows([
          {
            variant_id: "",
            product_name: "",
            article_number: "",
            category_name: "",
            size: "",
            colour: "",
            hsn_code: "",
            quantity: 1,
            unit_price: 0,
            discount_amount: 0,
            gst_rate: settings.gst_enabled ? settings.default_gst_rate : 0,
          },
        ]);
        setBillDiscount("0");
        setPaidTouched(false);
        setPaidAmount("");
        setRemarks("");
        router.refresh();
      } else {
        router.push(`/sales/${saleId}`);
        router.refresh();
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save sale", "error");
    } finally {
      setSaving(false);
    }
  }

  const fastValidRows = rows.filter((r) => r.product_name.trim() && r.quantity > 0);
  const fastPrintedTotal = fastValidRows.reduce((s, r) => s + r.quantity * r.unit_price, 0);
  const fastDistPreview = checkoutOpen
    ? distributeDiscountProportionally(
        fastValidRows.map((r) => ({ quantity: r.quantity, unitPrice: r.unit_price })),
        Number(finalPriceInput) || 0
      )
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">
            {posMode === "fast" ? "Fast POS Billing" : "New Sale Invoice"}
          </h1>
          <p className="text-sm text-slate-500">
            {posMode === "fast"
              ? "Scan barcode with iBall WBS-650MV → Press Enter → Enter final price & Cash/UPI"
              : `Invoice number will be generated automatically (${settings.invoice_prefix}-...)`}
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setPosMode("fast")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              posMode === "fast" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Fast POS
          </button>
          <button
            type="button"
            onClick={() => setPosMode("detailed")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              posMode === "detailed" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Detailed / GST
          </button>
        </div>
      </div>

      {posMode === "fast" ? (
        <div className="space-y-4">
          {/* Big Scan Bar */}
          <Card>
            <CardContent className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <ScanBarcode className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-blue-600" />
                  <Input
                    ref={scanRef}
                    autoFocus
                    data-barcode-input="true"
                    placeholder="Scan barcode with iBall WBS-650MV (or press Enter when done to checkout)..."
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (scanInput.trim()) {
                          handleBarcodeScan(scanInput);
                          setScanInput("");
                        } else if (fastValidRows.length > 0) {
                          openCheckoutPopup();
                        }
                      }
                    }}
                    className="h-12 pl-11 text-base"
                  />
                </div>
                <Select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) handleBarcodeScan(e.target.value);
                  }}
                  className="h-12 sm:w-64"
                >
                  <option value="">+ Or pick garment manually...</option>
                  {variants.map((v) => (
                    <option key={v.id} value={v.barcode || v.sku}>
                      {v.products?.name} ({v.size}/{v.colour}) · {formatINR(v.selling_price, false)}
                    </option>
                  ))}
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* Scanned Items Cart */}
          <Card>
            <CardContent className="p-0">
              {fastValidRows.length === 0 ? (
                <div className="py-12 text-center text-slate-500">
                  <ScanBarcode className="mx-auto mb-2 h-10 w-10 text-slate-300" />
                  <p className="font-medium">Ready to scan garments</p>
                  <p className="text-xs text-slate-400">
                    Repeated scans automatically increase quantity. Press Enter on empty box to finish.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {rows.map((row, idx) => {
                    if (!row.product_name.trim()) return null;
                    return (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-900">{row.product_name}</p>
                          <p className="text-xs text-slate-500">
                            {[row.size, row.colour].filter(Boolean).join(" / ")}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              updateRow(idx, { quantity: Math.max(1, row.quantity - 1) })
                            }
                          >
                            -
                          </Button>
                          <span className="w-8 text-center font-semibold">{row.quantity}</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => updateRow(idx, { quantity: row.quantity + 1 })}
                          >
                            +
                          </Button>
                        </div>
                        <div className="w-24">
                          <Input
                            type="number"
                            value={row.unit_price}
                            onChange={(e) =>
                              updateRow(idx, { unit_price: Number(e.target.value) || 0 })
                            }
                            className="h-9 text-right"
                          />
                        </div>
                        <div className="w-24 text-right font-bold text-slate-900">
                          {formatINR(row.quantity * row.unit_price, false)}
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="text-red-600"
                          onClick={() => removeRow(idx)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Bottom Checkout Bar */}
          <div className="flex flex-col items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row">
            <div>
              <p className="text-xs uppercase font-semibold text-slate-500">Printed Total</p>
              <p className="text-3xl font-bold text-slate-900">
                {formatINR(fastPrintedTotal, false)}
              </p>
            </div>
            <Button
              type="button"
              size="lg"
              variant="success"
              disabled={fastValidRows.length === 0}
              onClick={openCheckoutPopup}
              className="w-full sm:w-auto h-12 px-8 text-base"
            >
              <CheckCircle2 className="h-5 w-5" /> Complete Bill (Press Enter)
            </Button>
          </div>
        </div>
      ) : (
        <>

      {/* Header Fields */}
      <Card>
        <CardHeader>
          <CardTitle>Customer &amp; Bill Details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label required>Date</Label>
            <Input type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} />
          </div>
          <div>
            <Label>Sale Type</Label>
            <Select
              value={saleType}
              onChange={(e) => setSaleType(e.target.value as "retail" | "wholesale")}
            >
              <option value="retail">Retail</option>
              <option value="wholesale">Wholesale</option>
            </Select>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <Label className="mb-0" required>Customer</Label>
              <button
                type="button"
                onClick={() => setCustModalOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
              >
                <UserPlus className="h-3 w-3" /> Add New
              </button>
            </div>
            <Select value={customerId} onChange={(e) => handleCustomerChange(e.target.value)}>
              <option value="">Custom / Walk-in</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.mobile ? `(${c.mobile})` : ""}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Mobile Number</Label>
            <Input
              placeholder="Customer mobile"
              value={customerMobile}
              onChange={(e) => setCustomerMobile(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      {/* Line Items */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Garment Items</CardTitle>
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
            <Button type="button" size="sm" variant="outline" onClick={addRow}>
              <Plus className="h-4 w-4" /> Add Item
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {rows.map((row, idx) => {
            const calc = calculatedRows[idx];
            return (
              <div
                key={idx}
                className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-12 items-end"
              >
                <div className="sm:col-span-4">
                  <Label>Select Product Variant (or type below)</Label>
                  <Select
                    value={row.variant_id}
                    onChange={(e) => handleVariantSelect(idx, e.target.value)}
                  >
                    <option value="">-- Choose from Inventory --</option>
                    {variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.products?.name} ({v.size}/{v.colour}) · Stock: {v.available_qty} · {formatINR(v.selling_price, false)}
                      </option>
                    ))}
                  </Select>
                  {!row.variant_id && (
                    <Input
                      className="mt-1.5"
                      placeholder="Custom item name"
                      value={row.product_name}
                      onChange={(e) => updateRow(idx, { product_name: e.target.value })}
                    />
                  )}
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
                  <Label>Price (₹)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={row.unit_price}
                    onChange={(e) => updateRow(idx, { unit_price: Number(e.target.value) || 0 })}
                  />
                </div>
                <div className="sm:col-span-1">
                  <Label>Disc</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={row.discount_amount}
                    onChange={(e) =>
                      updateRow(idx, { discount_amount: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                {settings.gst_enabled && (
                  <div className="sm:col-span-1">
                    <Label>GST%</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={row.gst_rate}
                      onChange={(e) => updateRow(idx, { gst_rate: Number(e.target.value) || 0 })}
                    />
                  </div>
                )}
                <div className="sm:col-span-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500">Line Total</p>
                    <p className="text-sm font-bold">{formatINR(calc.lineTotal)}</p>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => removeRow(idx)}
                    className="text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Payment & Summary */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Payment &amp; Remarks</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label>Payment Method</Label>
                <Select
                  value={paymentMethod}
                  onChange={(e) => {
                    setPaymentMethod(e.target.value);
                    if (e.target.value === "credit") {
                      setPaidTouched(true);
                      setPaidAmount("0");
                    }
                  }}
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                  <option value="credit">Credit (Pay Later)</option>
                  <option value="mixed">Mixed</option>
                </Select>
              </div>
              <div>
                <Label>Amount Received (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={paidTouched ? paidAmount : String(totals.totalAmount)}
                  onChange={(e) => {
                    setPaidTouched(true);
                    setPaidAmount(e.target.value);
                  }}
                />
              </div>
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
              <Label>Remarks</Label>
              <Textarea
                placeholder="Optional notes..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Bill Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span>{formatINR(totals.subtotal)}</span>
            </div>
            {settings.gst_enabled && (
              <div className="flex justify-between">
                <span className="text-slate-600">GST ({settings.gst_pricing_mode})</span>
                <span>{formatINR(totals.gstTotal)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-600">Bill Discount</span>
              <span>-{formatINR(totals.billDiscount)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2.5 text-lg font-bold">
              <span>Grand Total</span>
              <span className="text-blue-600">{formatINR(totals.totalAmount)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Amount Received</span>
              <span>{formatINR(totals.paidAmount)}</span>
            </div>
            <div className="flex justify-between font-semibold text-red-600">
              <span>Pending Balance</span>
              <span>{formatINR(totals.balanceAmount)}</span>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => router.back()}>
                Cancel
              </Button>
              <Button variant="secondary" disabled={saving} onClick={() => handleSubmit(true)}>
                Save &amp; Add Another
              </Button>
              <Button disabled={saving} onClick={() => handleSubmit(false)}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save &amp; View Invoice
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Quick Add Customer */}
      <Dialog
        open={custModalOpen}
        onClose={() => setCustModalOpen(false)}
        title="Quick Add Customer"
      >
        <form onSubmit={handleQuickAddCustomer} className="space-y-4">
          <div>
            <Label required>Customer Name</Label>
            <Input
              autoFocus
              required
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
            />
          </div>
          <div>
            <Label>Mobile Number</Label>
            <Input value={newCustMobile} onChange={(e) => setNewCustMobile(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCustModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Add Customer</Button>
          </div>
        </form>
      </Dialog>

      {/* Fast POS Checkout Pop-up */}
      <Dialog
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title="Complete Bill"
        description={`Printed Total: ${formatINR(fastPrintedTotal, false)}`}
      >
        <form onSubmit={handleFastCheckoutSubmit} className="space-y-5">
          <div>
            <Label required className="text-base">Final Price Sold At (₹)</Label>
            <Input
              type="number"
              step="1"
              autoFocus
              required
              value={finalPriceInput}
              onChange={(e) => setFinalPriceInput(e.target.value)}
              className="h-14 text-2xl font-bold text-blue-600"
            />
            {Number(finalPriceInput) < fastPrintedTotal && fastDistPreview.length > 1 && (
              <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 border border-slate-200">
                <p className="font-semibold mb-1">Automatic discount distribution:</p>
                {fastValidRows.map((r, i) => (
                  <div key={i} className="flex justify-between">
                    <span>{r.product_name} (Printed: {formatINR(r.quantity * r.unit_price, false)})</span>
                    <span className="font-semibold">{formatINR(fastDistPreview[i]?.finalLineTotal ?? 0, false)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <Label required className="text-base">Payment Method</Label>
            <div className="grid grid-cols-2 gap-3 mt-1">
              <button
                type="button"
                onClick={() => setFastPayMethod("cash")}
                className={`flex items-center justify-center gap-2 rounded-xl border-2 py-4 text-base font-bold cursor-pointer ${
                  fastPayMethod === "cash"
                    ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                <Banknote className="h-5 w-5" /> Cash
              </button>
              <button
                type="button"
                onClick={() => setFastPayMethod("upi")}
                className={`flex items-center justify-center gap-2 rounded-xl border-2 py-4 text-base font-bold cursor-pointer ${
                  fastPayMethod === "upi"
                    ? "border-blue-600 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                <Smartphone className="h-5 w-5" /> UPI
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCheckoutOpen(false)}>
              Back
            </Button>
            <Button type="submit" variant="success" size="lg" disabled={saving}>
              {saving ? "Saving..." : "Save Bill"}
            </Button>
          </div>
        </form>
      </Dialog>
        </>
      )}
    </div>
  );
}
