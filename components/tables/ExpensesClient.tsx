"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Edit, Receipt, Zap } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatINR, formatDateIN, getTodayISO, getIndianFinancialYear } from "@/lib/utilities/format";
import type { Expense, UserRole } from "@/types/database";

export interface ExpenseShortcut {
  id: string;
  label: string;
  category_name: string;
  default_amount: number | null;
  payment_method: "cash" | "upi" | "bank_transfer" | "card";
  vendor_or_note: string | null;
}

const DEFAULT_SHORTCUTS: ExpenseShortcut[] = [
  {
    id: "builtin-maharashtra",
    label: "₹1,000 Maharashtra Vendors Payment",
    category_name: "Transportation",
    default_amount: 1000,
    payment_method: "cash",
    vendor_or_note: "Maharashtra Vendors Payment",
  },
  {
    id: "builtin-raju-tiffin",
    label: "₹160 Raju Tiffin",
    category_name: "Food and miscellaneous",
    default_amount: 160,
    payment_method: "cash",
    vendor_or_note: "Raju Tiffin",
  },
  {
    id: "builtin-tea",
    label: "Employee Tea (Enter ₹)",
    category_name: "Food and miscellaneous",
    default_amount: null,
    payment_method: "cash",
    vendor_or_note: "Employee Tea",
  },
];

export function ExpensesClient({
  businessId,
  role,
  initialExpenses,
  categories,
  shortcuts = [],
  initialAction,
}: {
  businessId: string;
  role: UserRole;
  initialExpenses: Expense[];
  categories: Array<{ id: string; name: string }>;
  shortcuts?: ExpenseShortcut[];
  initialAction?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [modalOpen, setModalOpen] = React.useState(initialAction === "new");
  const [editing, setEditing] = React.useState<Expense | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [catFilter, setCatFilter] = React.useState("all");

  const [expenseDate, setExpenseDate] = React.useState(getTodayISO());
  const [categoryName, setCategoryName] = React.useState(categories[0]?.name ?? "Shop rent");
  const [amount, setAmount] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState<"cash" | "upi" | "bank_transfer" | "card">("cash");
  const [description, setDescription] = React.useState("");

  const [shortcutModalOpen, setShortcutModalOpen] = React.useState(false);
  const [scLabel, setScLabel] = React.useState("");
  const [scAmount, setScAmount] = React.useState("");
  const [scCategory, setScCategory] = React.useState(categories[0]?.name ?? "Food and miscellaneous");

  const allShortcuts = shortcuts.length > 0 ? shortcuts : DEFAULT_SHORTCUTS;

  async function triggerShortcut(sc: ExpenseShortcut) {
    let amt = sc.default_amount;
    if (amt === null || amt <= 0) {
      const entered = prompt(`Enter amount (₹) for "${sc.label}":`);
      if (!entered) return;
      amt = Number(entered);
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      toast("Enter a valid positive amount", "error");
      return;
    }
    const supabase = createClient();
    const matchedCat = categories.find((c) => c.name === sc.category_name);
    const { error } = await supabase.from("expenses").insert({
      business_id: businessId,
      expense_date: getTodayISO(),
      category_id: matchedCat?.id ?? null,
      category_name: sc.category_name,
      amount: amt,
      payment_method: sc.payment_method,
      description: sc.vendor_or_note || sc.label,
    });
    if (error) {
      toast(error.message, "error");
      return;
    }
    toast(`Recorded ${formatINR(amt, false)} — ${sc.vendor_or_note || sc.label}`);
    router.refresh();
  }

  async function saveCustomShortcut(e: React.FormEvent) {
    e.preventDefault();
    if (!scLabel.trim()) return;
    const supabase = createClient();
    const { error } = await supabase.from("expense_shortcuts").insert({
      business_id: businessId,
      label: scLabel.trim(),
      category_name: scCategory,
      default_amount: scAmount ? Number(scAmount) : null,
      payment_method: "cash",
      vendor_or_note: scLabel.trim(),
    });
    if (error) {
      toast(error.message, "error");
      return;
    }
    toast("Shortcut saved");
    setShortcutModalOpen(false);
    setScLabel("");
    setScAmount("");
    router.refresh();
  }

  const today = getTodayISO();
  const thisMonth = today.slice(0, 7);
  const fy = getIndianFinancialYear();

  const todayTotal = initialExpenses
    .filter((e) => e.expense_date === today)
    .reduce((s, e) => s + Number(e.amount), 0);
  const monthTotal = initialExpenses
    .filter((e) => e.expense_date.startsWith(thisMonth))
    .reduce((s, e) => s + Number(e.amount), 0);
  const fyTotal = initialExpenses
    .filter((e) => e.expense_date >= fy.from && e.expense_date <= fy.to)
    .reduce((s, e) => s + Number(e.amount), 0);

  function openNew() {
    setEditing(null);
    setExpenseDate(getTodayISO());
    setCategoryName(categories[0]?.name ?? "Shop rent");
    setAmount("");
    setPaymentMethod("cash");
    setDescription("");
    setModalOpen(true);
  }

  function openEdit(exp: Expense) {
    setEditing(exp);
    setExpenseDate(exp.expense_date);
    setCategoryName(exp.category_name);
    setAmount(String(exp.amount));
    setPaymentMethod(exp.payment_method);
    setDescription(exp.description ?? "");
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      toast("Enter a valid positive amount", "error");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const matchedCat = categories.find((c) => c.name === categoryName);
      const payload = {
        expense_date: expenseDate,
        category_id: matchedCat?.id ?? null,
        category_name: categoryName.trim(),
        amount: numAmt,
        payment_method: paymentMethod,
        description: description.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from("expenses").update(payload).eq("id", editing.id);
        if (error) throw error;
        toast("Expense updated");
      } else {
        const { error } = await supabase
          .from("expenses")
          .insert({ ...payload, business_id: businessId });
        if (error) throw error;
        toast("Expense recorded");
      }
      setModalOpen(false);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save expense", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(exp: Expense) {
    if (!confirm(`Delete expense "${exp.category_name}" of ${formatINR(exp.amount)}?`)) return;
    const supabase = createClient();
    const { error } = await supabase.from("expenses").delete().eq("id", exp.id);
    if (error) {
      toast(error.message, "error");
      return;
    }
    toast("Expense deleted");
    router.refresh();
  }

  const filtered =
    catFilter === "all"
      ? initialExpenses
      : initialExpenses.filter((e) => e.category_name === catFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Expenses</h1>
          <p className="text-sm text-slate-500">Track shop rent, electricity, salaries, and daily costs</p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" /> Add Expense
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Today&apos;s Expenses</p>
            <p className="mt-1 text-xl font-bold">{formatINR(todayTotal)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">This Month</p>
            <p className="mt-1 text-xl font-bold">{formatINR(monthTotal)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{fy.label}</p>
            <p className="mt-1 text-xl font-bold text-amber-600">{formatINR(fyTotal)}</p>
          </CardContent>
        </Card>
      </div>

      {/* One-Click Recurring Expense Shortcuts */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-2.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase text-slate-500">
              <Zap className="h-3.5 w-3.5 text-amber-500" /> One-Click Recurring Expenses
            </span>
            <button
              type="button"
              onClick={() => setShortcutModalOpen(true)}
              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
            >
              + Custom Shortcut
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {allShortcuts.map((sc) => (
              <Button
                key={sc.id}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => triggerShortcut(sc)}
              >
                {sc.label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="max-w-xs">
        <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>{c.name}</option>
          ))}
        </Select>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <Receipt className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                    No expenses recorded.
                  </td>
                </tr>
              ) : (
                filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">{formatDateIN(exp.expense_date)}</td>
                    <td className="px-4 py-3 font-medium">{exp.category_name}</td>
                    <td className="px-4 py-3 text-slate-600">{exp.description ?? "-"}</td>
                    <td className="px-4 py-3 uppercase text-xs">{exp.payment_method}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatINR(exp.amount)}</td>
                    <td className="px-4 py-3 text-right">
                      {(role === "owner" || role === "accountant") && (
                        <div className="inline-flex gap-1">
                          <Button size="sm" variant="ghost" onClick={() => openEdit(exp)}>
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDelete(exp)}
                            className="text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Expense" : "Add Expense"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label required>Date</Label>
              <Input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
            </div>
            <div>
              <Label required>Category</Label>
              <Select value={categoryName} onChange={(e) => setCategoryName(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label required>Amount (₹)</Label>
              <Input
                type="number"
                step="0.01"
                autoFocus
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div>
              <Label>Payment Method</Label>
              <Select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as "cash" | "upi" | "bank_transfer" | "card")
                }
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>Description</Label>
            <Input
              placeholder="Optional note..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Expense"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={shortcutModalOpen}
        onClose={() => setShortcutModalOpen(false)}
        title="Add One-Click Expense Shortcut"
      >
        <form onSubmit={saveCustomShortcut} className="space-y-4">
          <div>
            <Label required>Shortcut Label</Label>
            <Input
              autoFocus
              required
              placeholder="e.g., ₹200 Courier Charge"
              value={scLabel}
              onChange={(e) => setScLabel(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Fixed Amount (₹) — leave blank to ask</Label>
              <Input
                type="number"
                placeholder="Optional"
                value={scAmount}
                onChange={(e) => setScAmount(e.target.value)}
              />
            </div>
            <div>
              <Label>Category</Label>
              <Select value={scCategory} onChange={(e) => setScCategory(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setShortcutModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Shortcut</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
