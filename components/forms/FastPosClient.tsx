"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ScanBarcode,
  Trash2,
  CheckCircle2,
  Banknote,
  Smartphone,
  History,
  ShoppingBag,
  AlertTriangle,
  Eye,
  Ban,
  CloudOff,
  RefreshCw,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useBarcodeScanner, playScanBeep } from "@/hooks/useBarcodeScanner";
import {
  cacheVariantsOffline,
  getCachedVariantsOffline,
  getOfflineBills,
  saveOfflineBill,
  removeOfflineBill,
  isNetworkError,
  type OfflineSalePayload,
} from "@/lib/utilities/offlineQueue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { distributeDiscountProportionally } from "@/lib/calculations/invoice";
import { formatINR, formatDateIN, getTodayISO } from "@/lib/utilities/format";
import type { ProductVariant, UserRole } from "@/types/database";

interface CartItem {
  variant_id: string;
  product_name: string;
  article_number: string;
  category_name: string;
  size: string;
  colour: string;
  quantity: number;
  cost_price: number;
  printed_price: number;
  unit_price: number;
}

interface BillHistoryRow {
  id: string;
  invoice_number: string;
  sale_date: string;
  total_amount: number;
  payment_method: string;
  status: string;
  created_at: string;
  sale_items: Array<{
    id: string;
    product_name: string;
    size: string | null;
    colour: string | null;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
}

export function FastPosClient({
  businessId,
  role,
  variants,
  initialBills,
  selectedDate,
}: {
  businessId: string;
  role: UserRole;
  variants: ProductVariant[];
  initialBills: BillHistoryRow[];
  selectedDate: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<"pos" | "history">("pos");
  const [cart, setCart] = React.useState<CartItem[]>([]);
  const [scanInput, setScanInput] = React.useState("");
  const scanRef = React.useRef<HTMLInputElement>(null);

  // Checkout modal
  const [checkoutOpen, setCheckoutOpen] = React.useState(false);
  const [finalPriceInput, setFinalPriceInput] = React.useState("");
  const [payMethod, setPayMethod] = React.useState<"cash" | "upi">("cash");
  const [saving, setSaving] = React.useState(false);

  // Bill detail modal in History
  const [viewingBill, setViewingBill] = React.useState<BillHistoryRow | null>(null);

  // Offline queue & cached variants
  const [offlineBills, setOfflineBills] = React.useState<OfflineSalePayload[]>(() =>
    getOfflineBills(businessId)
  );
  const [syncing, setSyncing] = React.useState(false);
  const syncingRef = React.useRef(false);

  const activeVariants = React.useMemo(() => {
    if (variants.length > 0) return variants;
    return getCachedVariantsOffline(businessId);
  }, [variants, businessId]);

  React.useEffect(() => {
    if (variants.length > 0) {
      cacheVariantsOffline(businessId, variants);
    }
  }, [businessId, variants]);

  const syncPendingBills = React.useCallback(async () => {
    if (syncingRef.current) return;
    const queued = getOfflineBills(businessId);
    if (queued.length === 0 || !navigator.onLine) return;

    syncingRef.current = true;
    setSyncing(true);
    let syncedCount = 0;

    try {
      const supabase = createClient();
      for (const bill of [...queued].reverse()) {
        const { error } = await supabase.rpc("create_sale_tx", {
          p_business_id: bill.businessId,
          p_sale_date: bill.saleDate,
          p_sale_type: "retail",
          p_customer_id: null,
          p_customer_name: "Walk-in Customer",
          p_customer_mobile: null,
          p_discount_amount: 0,
          p_paid_amount: bill.paidAmount,
          p_payment_method: bill.paymentMethod,
          p_due_date: null,
          p_remarks: `Synced offline bill (${bill.localId})`,
          p_items: bill.items,
        });
        if (error) {
          if (isNetworkError(error)) break;
          toast(`Sync failed for ${bill.localId}: ${error.message}`, "error");
          break;
        }
        removeOfflineBill(businessId, bill.localId);
        syncedCount++;
      }
      setOfflineBills(getOfflineBills(businessId));
      if (syncedCount > 0) {
        toast(`Synced ${syncedCount} offline bill(s) to cloud!`);
        router.refresh();
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [businessId, router, toast]);

  React.useEffect(() => {
    const onOnline = () => {
      syncPendingBills();
    };
    window.addEventListener("online", onOnline);
    const timer =
      navigator.onLine && getOfflineBills(businessId).length > 0
        ? window.setTimeout(syncPendingBills, 100)
        : undefined;
    return () => {
      window.removeEventListener("online", onOnline);
      if (timer) window.clearTimeout(timer);
    };
  }, [businessId, syncPendingBills]);

  const handleBarcodeScan = React.useCallback(
    (code: string) => {
      const q = code.trim().toLowerCase();
      if (!q) return;
      const match = activeVariants.find(
        (v) => (v.barcode ?? "").toLowerCase() === q || v.sku.toLowerCase() === q
      );
      if (!match) {
        playScanBeep(false);
        toast(`No product found for "${code}"`, "error");
        return;
      }
      playScanBeep(true);
      setCart((prev) => {
        const idx = prev.findIndex((item) => item.variant_id === match.id);
        if (idx !== -1) {
          return prev.map((item, i) =>
            i === idx ? { ...item, quantity: item.quantity + 1 } : item
          );
        }
        return [
          ...prev,
          {
            variant_id: match.id,
            product_name: match.products?.name ?? "Garment",
            article_number: match.products?.article_number ?? "",
            category_name: match.products?.categories?.name ?? "",
            size: match.size,
            colour: match.colour,
            quantity: 1,
            cost_price: Number(match.purchase_price),
            printed_price: Number(match.selling_price),
            unit_price: Number(match.selling_price),
          },
        ];
      });
      toast(`Added ${match.products?.name} (${match.size}/${match.colour})`);
    },
    [activeVariants, toast]
  );

  useBarcodeScanner({
    onScan: handleBarcodeScan,
    enabled: tab === "pos" && !checkoutOpen && !viewingBill,
  });

  const printedTotal = cart.reduce((s, i) => s + i.quantity * i.unit_price, 0);

  function openCheckout() {
    if (cart.length === 0) {
      toast("Scan at least one product first", "error");
      return;
    }
    setFinalPriceInput(String(Math.round(printedTotal)));
    setPayMethod("cash");
    setCheckoutOpen(true);
  }

  const distPreview = checkoutOpen
    ? distributeDiscountProportionally(
        cart.map((i) => ({ quantity: i.quantity, unitPrice: i.unit_price })),
        Number(finalPriceInput) || 0
      )
    : [];

  const belowCostWarning =
    checkoutOpen &&
    cart.some((item, idx) => {
      const eff = distPreview[idx]?.effectiveUnitPrice ?? item.unit_price;
      return item.cost_price > 0 && eff < item.cost_price;
    });

  async function saveBill(e: React.FormEvent) {
    e.preventDefault();
    if (cart.length === 0) return;
    const finalAmt = Math.max(0, Number(finalPriceInput) || 0);
    const distributed = distributeDiscountProportionally(
      cart.map((i) => ({ quantity: i.quantity, unitPrice: i.unit_price })),
      finalAmt
    );

    setSaving(true);
    const itemsPayload = cart.map((item, idx) => ({
      variant_id: item.variant_id,
      product_name: item.product_name,
      article_number: item.article_number || null,
      category_name: item.category_name || null,
      size: item.size || null,
      colour: item.colour || null,
      hsn_code: null as null,
      quantity: item.quantity,
      unit_price: item.unit_price,
      discount_amount: distributed[idx].discountAmount,
      gst_rate: 0,
      gst_amount: 0,
      line_total: distributed[idx].finalLineTotal,
    }));
    const today = getTodayISO();

    const queueOffline = () => {
      const localId = `OFF-${Date.now().toString().slice(-5)}`;
      const next = saveOfflineBill(businessId, {
        localId,
        businessId,
        saleDate: today,
        paidAmount: finalAmt,
        paymentMethod: payMethod,
        createdAt: new Date().toISOString(),
        items: itemsPayload,
      });
      setOfflineBills(next);
      playScanBeep(true);
      toast(`Saved offline (${localId}) — will sync when online`, "info");
      setCheckoutOpen(false);
      setCart([]);
      setScanInput("");
      setTimeout(() => scanRef.current?.focus(), 60);
    };

    try {
      if (!navigator.onLine) {
        queueOffline();
        return;
      }

      const supabase = createClient();
      const { error } = await supabase.rpc("create_sale_tx", {
        p_business_id: businessId,
        p_sale_date: today,
        p_sale_type: "retail",
        p_customer_id: null,
        p_customer_name: "Walk-in Customer",
        p_customer_mobile: null,
        p_discount_amount: 0,
        p_paid_amount: finalAmt,
        p_payment_method: payMethod,
        p_due_date: null,
        p_remarks: null,
        p_items: itemsPayload,
      });

      if (error) {
        if (isNetworkError(error)) {
          queueOffline();
          return;
        }
        throw error;
      }
      playScanBeep(true);
      toast(`Bill saved (${payMethod.toUpperCase()}) — ${formatINR(finalAmt, false)}`);
      setCheckoutOpen(false);
      setCart([]);
      setScanInput("");
      router.refresh();
      setTimeout(() => scanRef.current?.focus(), 60);
    } catch (err) {
      if (isNetworkError(err)) {
        queueOffline();
      } else {
        toast(err instanceof Error ? err.message : "Failed to save bill", "error");
      }
    } finally {
      setSaving(false);
    }
  }

  async function cancelBill(bill: BillHistoryRow) {
    if (!confirm(`Cancel bill ${bill.invoice_number} and restore stock?`)) return;
    const supabase = createClient();
    const { error } = await supabase.rpc("cancel_sale_tx", {
      p_sale_id: bill.id,
      p_reason: "Cancelled from POS history",
    });
    if (error) {
      toast(error.message, "error");
      return;
    }
    toast(`Bill ${bill.invoice_number} cancelled`);
    setViewingBill(null);
    router.refresh();
  }

  const dayTotal = initialBills
    .filter((b) => b.status === "active")
    .reduce((s, b) => s + Number(b.total_amount), 0);

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Fast Billing</h1>
          <p className="text-sm text-slate-500">
            Scan products → Press Enter → Enter final price &amp; Cash/UPI → Saved
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => {
              setTab("pos");
              setTimeout(() => scanRef.current?.focus(), 50);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              tab === "pos" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <ShoppingBag className="h-4 w-4" /> New Sale
          </button>
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              tab === "history" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <History className="h-4 w-4" /> Day&apos;s Bills ({initialBills.length})
          </button>
        </div>
      </div>

      {/* Pending Offline Bills Banner */}
      {offlineBills.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="flex items-center gap-2 font-medium">
            <CloudOff className="h-4 w-4 text-amber-600" />
            <span>
              {offlineBills.length} offline bill(s) saved locally and waiting to sync.
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={syncPendingBills} disabled={syncing}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Sync Now"}
          </Button>
        </div>
      )}

      {tab === "pos" ? (
        <div className="space-y-4">
          {/* Scan Box */}
          <Card>
            <CardContent className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                  <ScanBarcode className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-blue-600" />
                  <Input
                    ref={scanRef}
                    autoFocus
                    data-barcode-input="true"
                    placeholder="Scan barcode with iBall WBS-650MV (press Enter on empty box to finish)..."
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (scanInput.trim()) {
                          handleBarcodeScan(scanInput);
                          setScanInput("");
                        } else if (cart.length > 0) {
                          openCheckout();
                        }
                      }
                    }}
                    className="h-12 pl-11 text-base"
                  />
                </div>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) handleBarcodeScan(e.target.value);
                  }}
                  className="h-12 rounded-lg border border-slate-300 bg-white px-3 text-sm sm:w-64"
                >
                  <option value="">+ Pick product manually...</option>
                  {activeVariants.map((v) => (
                    <option key={v.id} value={v.barcode || v.sku}>
                      {v.products?.name} ({v.size}/{v.colour}) · {formatINR(v.selling_price, false)}
                    </option>
                  ))}
                </select>
              </div>
            </CardContent>
          </Card>

          {/* Cart Items */}
          <Card>
            <CardContent className="p-0">
              {cart.length === 0 ? (
                <div className="py-14 text-center text-slate-500">
                  <ScanBarcode className="mx-auto mb-2 h-10 w-10 text-slate-300" />
                  <p className="font-medium">Ready for next sale — scan a garment barcode</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {cart.map((item, idx) => (
                    <div
                      key={item.variant_id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900">{item.product_name}</p>
                        <p className="text-xs text-slate-500">
                          {item.size} / {item.colour}
                          {role !== "employee" && item.cost_price > 0
                            ? ` · CP: ${formatINR(item.cost_price, false)}`
                            : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setCart((p) =>
                              p.map((x, i) =>
                                i === idx ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x
                              )
                            )
                          }
                        >
                          -
                        </Button>
                        <span className="w-8 text-center font-semibold">{item.quantity}</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setCart((p) =>
                              p.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + 1 } : x))
                            )
                          }
                        >
                          +
                        </Button>
                      </div>

                      <div className="w-24">
                        <Input
                          type="number"
                          value={item.unit_price}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setCart((p) =>
                              p.map((x, i) => (i === idx ? { ...x, unit_price: val } : x))
                            );
                          }}
                          className="h-9 text-right"
                          title="Edit selling price"
                        />
                      </div>

                      <div className="w-24 text-right font-bold text-slate-900">
                        {formatINR(item.quantity * item.unit_price, false)}
                      </div>

                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="text-red-600 hover:bg-red-50"
                        title="Remove mistakenly entered product"
                        onClick={() => setCart((p) => p.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Bottom Total & Complete Bill */}
          <div className="flex flex-col items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row">
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500">Printed Label Total</p>
              <p className="text-3xl font-bold text-slate-900">{formatINR(printedTotal, false)}</p>
            </div>
            <Button
              type="button"
              size="lg"
              variant="success"
              disabled={cart.length === 0}
              onClick={openCheckout}
              className="w-full sm:w-auto h-12 px-8 text-base"
            >
              <CheckCircle2 className="h-5 w-5" /> Enter Final Price (Enter)
            </Button>
          </div>
        </div>
      ) : (
        /* History Tab */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-3">
              <Label className="mb-0">Date:</Label>
              <Input
                type="date"
                value={selectedDate}
                onChange={(e) => router.push(`/sales?date=${e.target.value}`)}
                className="w-44"
              />
            </div>
            <div className="text-sm">
              Total on {formatDateIN(selectedDate)}:{" "}
              <strong className="text-lg text-blue-600">{formatINR(dayTotal, false)}</strong>
            </div>
          </div>

          <Card className="overflow-hidden">
            {offlineBills.length === 0 && initialBills.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                No bills recorded on {formatDateIN(selectedDate)}.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {offlineBills.map((ob) => (
                  <div
                    key={ob.localId}
                    className="flex items-center justify-between bg-amber-50/50 px-4 py-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-amber-700">
                          {ob.localId}
                        </span>
                        <Badge variant="warning">Pending Sync</Badge>
                        <Badge variant={ob.paymentMethod === "upi" ? "info" : "success"}>
                          {ob.paymentMethod.toUpperCase()}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {ob.items.map((i) => `${i.product_name} ×${i.quantity}`).join(", ")}
                      </p>
                    </div>
                    <span className="font-bold">{formatINR(ob.paidAmount, false)}</span>
                  </div>
                ))}
                {initialBills.map((bill) => (
                  <div
                    key={bill.id}
                    onClick={() => setViewingBill(bill)}
                    className="flex items-center justify-between px-4 py-3 hover:bg-slate-50 cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-blue-600">
                          {bill.invoice_number}
                        </span>
                        <Badge variant={bill.payment_method === "upi" ? "info" : "success"}>
                          {bill.payment_method.toUpperCase()}
                        </Badge>
                        {bill.status === "cancelled" && <Badge variant="destructive">Cancelled</Badge>}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {bill.sale_items.map((i) => `${i.product_name} ×${i.quantity}`).join(", ")}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold">{formatINR(bill.total_amount, false)}</span>
                      <Eye className="h-4 w-4 text-slate-400" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Checkout Pop-up */}
      <Dialog
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title="Save Bill"
        description={`Printed Total: ${formatINR(printedTotal, false)}`}
      >
        <form onSubmit={saveBill} className="space-y-5">
          <div>
            <Label required className="text-base">Final Sale Price (₹)</Label>
            <Input
              type="number"
              step="1"
              autoFocus
              required
              value={finalPriceInput}
              onChange={(e) => setFinalPriceInput(e.target.value)}
              className="h-14 text-2xl font-bold text-blue-600"
            />
            {belowCostWarning && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Warning: Negotiated price puts at least one item below its Cost Price!
              </p>
            )}
            {cart.length > 1 && Number(finalPriceInput) !== printedTotal && (
              <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 border border-slate-200 space-y-1">
                <p className="font-semibold">Adjusted item prices:</p>
                {cart.map((item, idx) => (
                  <div key={item.variant_id} className="flex justify-between">
                    <span>
                      {item.product_name} (Label: {formatINR(item.quantity * item.unit_price, false)})
                    </span>
                    <span className="font-semibold">
                      {formatINR(distPreview[idx]?.finalLineTotal ?? 0, false)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <Label required className="text-base">Payment Mode</Label>
            <div className="grid grid-cols-2 gap-3 mt-1">
              <button
                type="button"
                onClick={() => setPayMethod("cash")}
                className={`flex items-center justify-center gap-2 rounded-xl border-2 py-4 text-base font-bold cursor-pointer ${
                  payMethod === "cash"
                    ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                <Banknote className="h-5 w-5" /> Cash
              </button>
              <button
                type="button"
                onClick={() => setPayMethod("upi")}
                className={`flex items-center justify-center gap-2 rounded-xl border-2 py-4 text-base font-bold cursor-pointer ${
                  payMethod === "upi"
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

      {/* Bill Detail Modal */}
      <Dialog
        open={!!viewingBill}
        onClose={() => setViewingBill(null)}
        title={`Bill ${viewingBill?.invoice_number ?? ""}`}
        description={viewingBill ? `${formatDateIN(viewingBill.sale_date)} · ${viewingBill.payment_method.toUpperCase()}` : undefined}
      >
        {viewingBill && (
          <div className="space-y-4">
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {viewingBill.sale_items.map((item) => (
                <div key={item.id} className="flex justify-between p-3 text-sm">
                  <div>
                    <p className="font-medium">{item.product_name}</p>
                    <p className="text-xs text-slate-500">
                      {[item.size, item.colour].filter(Boolean).join(" / ")} · Qty: {item.quantity}
                    </p>
                  </div>
                  <span className="font-semibold">{formatINR(item.line_total, false)}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between font-bold text-lg">
              <span>Total</span>
              <span>{formatINR(viewingBill.total_amount, false)}</span>
            </div>
            <div className="flex justify-between pt-2">
              {viewingBill.status === "active" && (role === "owner" || role === "accountant") && (
                <Button variant="destructive" size="sm" onClick={() => cancelBill(viewingBill)}>
                  <Ban className="h-4 w-4" /> Cancel Bill
                </Button>
              )}
              <Button variant="outline" onClick={() => setViewingBill(null)} className="ml-auto">
                Close
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
