"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, IndianRupee } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Badge, PaymentStatusBadge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatINR, formatDateIN, getTodayISO } from "@/lib/utilities/format";
import type { Customer, Payment, Purchase, Sale, Supplier } from "@/types/database";

interface PaymentsClientProps {
  businessId: string;
  receivables: Sale[];
  payables: Purchase[];
  payments: Payment[];
  customers: Customer[];
  suppliers: Supplier[];
  initialTab?: string;
  initialAction?: string;
  initialCustomerId?: string;
  initialSupplierId?: string;
}

export function PaymentsClient({
  businessId,
  receivables,
  payables,
  payments,
  customers,
  suppliers,
  initialTab = "receivables",
  initialAction,
  initialCustomerId,
  initialSupplierId,
}: PaymentsClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<"receivables" | "payables" | "history">(
    initialTab === "payables" ? "payables" : initialTab === "history" ? "history" : "receivables"
  );

  const [modalOpen, setModalOpen] = React.useState(
    initialAction === "receive" || initialAction === "pay"
  );
  const [direction, setDirection] = React.useState<"in" | "out">(
    initialAction === "pay" ? "out" : "in"
  );
  const [partyId, setPartyId] = React.useState(
    initialAction === "pay"
      ? initialSupplierId ?? suppliers[0]?.id ?? ""
      : initialCustomerId ?? customers[0]?.id ?? ""
  );
  const [paymentDate, setPaymentDate] = React.useState(getTodayISO());
  const [amount, setAmount] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState("cash");
  const [referenceNumber, setReferenceNumber] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const totalReceivables = receivables.reduce((s, r) => s + Number(r.balance_amount), 0);
  const totalPayables = payables.reduce((s, p) => s + Number(p.balance_amount), 0);

  function openPaymentModal(dir: "in" | "out", selectedPartyId?: string, suggestedAmt?: number) {
    setDirection(dir);
    setPartyId(
      selectedPartyId ?? (dir === "in" ? customers[0]?.id ?? "" : suppliers[0]?.id ?? "")
    );
    setAmount(suggestedAmt ? String(suggestedAmt) : "");
    setPaymentDate(getTodayISO());
    setReferenceNumber("");
    setNotes("");
    setModalOpen(true);
  }

  // Auto-allocate payment FIFO across open invoices of the selected party
  function computeAutoAllocations(dir: "in" | "out", pId: string, payAmount: number) {
    let remaining = payAmount;
    const allocations: Array<{ invoice_id: string; amount: number }> = [];
    const openInvoices =
      dir === "in"
        ? receivables.filter((s) => s.customer_id === pId)
        : payables.filter((p) => p.supplier_id === pId);

    for (const inv of openInvoices) {
      if (remaining <= 0) break;
      const due = Number(inv.balance_amount);
      if (due <= 0) continue;
      const alloc = Math.min(remaining, due);
      allocations.push({ invoice_id: inv.id, amount: Math.round(alloc * 100) / 100 });
      remaining = Math.round((remaining - alloc) * 100) / 100;
    }
    return allocations;
  }

  async function handleSavePayment(e: React.FormEvent) {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!partyId || !Number.isFinite(numAmt) || numAmt <= 0) {
      toast("Select a party and enter a valid positive amount", "error");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const allocations = computeAutoAllocations(direction, partyId, numAmt);
      const { error } = await supabase.rpc("record_payment_tx", {
        p_business_id: businessId,
        p_payment_date: paymentDate,
        p_direction: direction,
        p_party_type: direction === "in" ? "customer" : "supplier",
        p_customer_id: direction === "in" ? partyId : null,
        p_supplier_id: direction === "out" ? partyId : null,
        p_amount: numAmt,
        p_payment_method: paymentMethod,
        p_reference_number: referenceNumber.trim() || null,
        p_notes: notes.trim() || null,
        p_allocations: allocations,
      });
      if (error) throw error;
      toast(direction === "in" ? "Payment received!" : "Payment recorded!");
      setModalOpen(false);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to record payment", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Payments &amp; Dues
          </h1>
          <p className="text-sm text-slate-500">
            Track receivables, payables, partial payments, and invoice allocations
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="success" onClick={() => openPaymentModal("in")}>
            <ArrowDownLeft className="h-4 w-4" /> Receive Payment
          </Button>
          <Button variant="outline" onClick={() => openPaymentModal("out")}>
            <ArrowUpRight className="h-4 w-4" /> Make Payment
          </Button>
        </div>
      </div>

      {/* Summary */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Total Receivables (To Collect)</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">{formatINR(totalReceivables)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Total Payables (To Pay)</p>
            <p className="mt-1 text-2xl font-bold text-red-600">{formatINR(totalPayables)}</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        {[
          { id: "receivables", label: `Receivables (${receivables.length})` },
          { id: "payables", label: `Payables (${payables.length})` },
          { id: "history", label: `Payment History (${payments.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as "receivables" | "payables" | "history")}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium cursor-pointer ${
              tab === t.id
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "receivables" && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receivables.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No pending customer receivables.
                    </td>
                  </tr>
                ) : (
                  receivables.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono text-xs">
                        <Link href={`/sales/${s.id}`} className="text-blue-600 hover:underline">
                          {s.invoice_number}
                        </Link>
                      </td>
                      <td className="px-4 py-3">{formatDateIN(s.sale_date)}</td>
                      <td className="px-4 py-3 font-medium">{s.customer_name}</td>
                      <td className="px-4 py-3 text-right">{formatINR(s.total_amount)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {formatINR(s.balance_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <PaymentStatusBadge status={s.payment_status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {s.customer_id && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              openPaymentModal("in", s.customer_id!, Number(s.balance_amount))
                            }
                          >
                            Collect
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === "payables" && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Purchase #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payables.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No pending supplier payables.
                    </td>
                  </tr>
                ) : (
                  payables.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs">
                        <Link href={`/purchases/${p.id}`} className="text-blue-600 hover:underline">
                          {p.purchase_number}
                        </Link>
                      </td>
                      <td className="px-4 py-3">{formatDateIN(p.purchase_date)}</td>
                      <td className="px-4 py-3 font-medium">{p.supplier_name}</td>
                      <td className="px-4 py-3 text-right">{formatINR(p.total_amount)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-red-600">
                        {formatINR(p.balance_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <PaymentStatusBadge status={p.payment_status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {p.supplier_id && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              openPaymentModal("out", p.supplier_id!, Number(p.balance_amount))
                            }
                          >
                            Pay
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === "history" && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Payment #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Party</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      <IndianRupee className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                      No payments recorded yet.
                    </td>
                  </tr>
                ) : (
                  payments.map((pay) => (
                    <tr key={pay.id}>
                      <td className="px-4 py-3 font-mono text-xs font-medium">{pay.payment_number}</td>
                      <td className="px-4 py-3">{formatDateIN(pay.payment_date)}</td>
                      <td className="px-4 py-3">
                        <Badge variant={pay.direction === "in" ? "success" : "info"}>
                          {pay.direction === "in" ? "Received" : "Paid Out"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-medium">
                        {pay.customers?.name ?? pay.suppliers?.name ?? "-"}
                      </td>
                      <td className="px-4 py-3 uppercase text-xs">{pay.payment_method}</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatINR(pay.amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Record Payment Modal */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={direction === "in" ? "Receive Customer Payment" : "Make Supplier Payment"}
        description="Payment is automatically allocated to the oldest pending invoices."
      >
        <form onSubmit={handleSavePayment} className="space-y-4">
          <div>
            <Label required>{direction === "in" ? "Customer" : "Supplier"}</Label>
            <Select value={partyId} onChange={(e) => setPartyId(e.target.value)}>
              {(direction === "in" ? customers : suppliers).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label required>Date</Label>
              <Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            </div>
            <div>
              <Label required>Amount (₹)</Label>
              <Input
                type="number"
                step="0.01"
                required
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Payment Method</Label>
              <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
                <option value="mixed">Mixed</option>
              </Select>
            </div>
            <div>
              <Label>Reference / UTR #</Label>
              <Input value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Notes</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Payment"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
