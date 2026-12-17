"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search, Eye, Edit, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatINR } from "@/lib/utilities/format";
import type { Customer } from "@/types/database";

interface CustomerWithBalance extends Customer {
  outstanding: number;
}

export function CustomersClient({
  businessId,
  initialCustomers,
}: {
  businessId: string;
  initialCustomers: CustomerWithBalance[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [search, setSearch] = React.useState("");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CustomerWithBalance | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [name, setName] = React.useState("");
  const [mobile, setMobile] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [gstin, setGstin] = React.useState("");
  const [openingBalance, setOpeningBalance] = React.useState("0");
  const [creditLimit, setCreditLimit] = React.useState("0");
  const [notes, setNotes] = React.useState("");

  function openNew() {
    setEditing(null);
    setName("");
    setMobile("");
    setAddress("");
    setGstin("");
    setOpeningBalance("0");
    setCreditLimit("0");
    setNotes("");
    setModalOpen(true);
  }

  function openEdit(c: CustomerWithBalance) {
    setEditing(c);
    setName(c.name);
    setMobile(c.mobile ?? "");
    setAddress(c.address ?? "");
    setGstin(c.gstin ?? "");
    setOpeningBalance(String(c.opening_balance));
    setCreditLimit(String(c.credit_limit));
    setNotes(c.notes ?? "");
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast("Customer name is required", "error");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const payload = {
        name: name.trim(),
        mobile: mobile.trim() || null,
        address: address.trim() || null,
        gstin: gstin.trim().toUpperCase() || null,
        opening_balance: Number(openingBalance) || 0,
        credit_limit: Number(creditLimit) || 0,
        notes: notes.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from("customers").update(payload).eq("id", editing.id);
        if (error) throw error;
        toast("Customer updated");
      } else {
        const { error } = await supabase
          .from("customers")
          .insert({ ...payload, business_id: businessId });
        if (error) throw error;
        toast("Customer added");
      }
      setModalOpen(false);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save customer", "error");
    } finally {
      setSaving(false);
    }
  }

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return initialCustomers;
    return initialCustomers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.mobile ?? "").toLowerCase().includes(q) ||
        (c.gstin ?? "").toLowerCase().includes(q)
    );
  }, [initialCustomers, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Customers</h1>
          <p className="text-sm text-slate-500">Manage customer accounts, credit limits, and ledgers</p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" /> Add Customer
        </Button>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          placeholder="Search customer by name, mobile, GSTIN..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      <Card className="hidden md:block overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Mobile</th>
              <th className="px-4 py-3">GSTIN</th>
              <th className="px-4 py-3 text-right">Outstanding Balance</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  <Users className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                  No customers found.
                </td>
              </tr>
            ) : (
              filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-medium">
                    <Link href={`/customers/${c.id}`} className="text-blue-600 hover:underline">
                      {c.name}
                    </Link>
                    {c.is_walk_in && (
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                        Walk-in
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{c.mobile ?? "-"}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{c.gstin ?? "-"}</td>
                  <td className="px-4 py-3 text-right font-semibold">
                    <span className={c.outstanding > 0 ? "text-emerald-700" : "text-slate-600"}>
                      {formatINR(c.outstanding)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1">
                      <Link href={`/customers/${c.id}`}>
                        <Button size="sm" variant="ghost" title="View Ledger">
                          <Eye className="h-4 w-4" />
                        </Button>
                      </Link>
                      <Button size="sm" variant="ghost" title="Edit" onClick={() => openEdit(c)}>
                        <Edit className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      <div className="space-y-3 md:hidden">
        {filtered.map((c) => (
          <Card key={c.id}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <Link href={`/customers/${c.id}`} className="font-semibold text-blue-600">
                  {c.name}
                </Link>
                <span className="font-semibold text-emerald-700">{formatINR(c.outstanding)}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{c.mobile ?? "No mobile"}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Customer" : "Add Customer"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <Label required>Customer Name</Label>
            <Input autoFocus required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Mobile Number</Label>
              <Input value={mobile} onChange={(e) => setMobile(e.target.value)} />
            </div>
            <div>
              <Label>GSTIN</Label>
              <Input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} />
            </div>
          </div>
          <div>
            <Label>Address</Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Opening Balance (₹)</Label>
              <Input
                type="number"
                step="0.01"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
              />
            </div>
            <div>
              <Label>Credit Limit (₹)</Label>
              <Input
                type="number"
                step="0.01"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Customer"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
