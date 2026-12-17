"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search, Eye, Edit, Truck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatINR } from "@/lib/utilities/format";
import type { Supplier } from "@/types/database";

interface SupplierWithBalance extends Supplier {
  outstanding: number;
}

export function SuppliersClient({
  businessId,
  initialSuppliers,
}: {
  businessId: string;
  initialSuppliers: SupplierWithBalance[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [search, setSearch] = React.useState("");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SupplierWithBalance | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [name, setName] = React.useState("");
  const [contactPerson, setContactPerson] = React.useState("");
  const [mobile, setMobile] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [gstin, setGstin] = React.useState("");
  const [openingBalance, setOpeningBalance] = React.useState("0");
  const [bankName, setBankName] = React.useState("");
  const [bankAccount, setBankAccount] = React.useState("");
  const [bankIfsc, setBankIfsc] = React.useState("");
  const [notes, setNotes] = React.useState("");

  function openNew() {
    setEditing(null);
    setName("");
    setContactPerson("");
    setMobile("");
    setAddress("");
    setGstin("");
    setOpeningBalance("0");
    setBankName("");
    setBankAccount("");
    setBankIfsc("");
    setNotes("");
    setModalOpen(true);
  }

  function openEdit(s: SupplierWithBalance) {
    setEditing(s);
    setName(s.name);
    setContactPerson(s.contact_person ?? "");
    setMobile(s.mobile ?? "");
    setAddress(s.address ?? "");
    setGstin(s.gstin ?? "");
    setOpeningBalance(String(s.opening_balance));
    setBankName(s.bank_name ?? "");
    setBankAccount(s.bank_account_number ?? "");
    setBankIfsc(s.bank_ifsc ?? "");
    setNotes(s.notes ?? "");
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast("Supplier name is required", "error");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const payload = {
        name: name.trim(),
        contact_person: contactPerson.trim() || null,
        mobile: mobile.trim() || null,
        address: address.trim() || null,
        gstin: gstin.trim().toUpperCase() || null,
        opening_balance: Number(openingBalance) || 0,
        bank_name: bankName.trim() || null,
        bank_account_number: bankAccount.trim() || null,
        bank_ifsc: bankIfsc.trim().toUpperCase() || null,
        notes: notes.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from("suppliers").update(payload).eq("id", editing.id);
        if (error) throw error;
        toast("Supplier updated");
      } else {
        const { error } = await supabase
          .from("suppliers")
          .insert({ ...payload, business_id: businessId });
        if (error) throw error;
        toast("Supplier added");
      }
      setModalOpen(false);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save supplier", "error");
    } finally {
      setSaving(false);
    }
  }

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return initialSuppliers;
    return initialSuppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.contact_person ?? "").toLowerCase().includes(q) ||
        (s.mobile ?? "").toLowerCase().includes(q) ||
        (s.gstin ?? "").toLowerCase().includes(q)
    );
  }, [initialSuppliers, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Suppliers</h1>
          <p className="text-sm text-slate-500">Manage garment wholesalers, vendors, and payable ledgers</p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" /> Add Supplier
        </Button>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          placeholder="Search supplier by name, contact, mobile..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      <Card className="hidden md:block overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Supplier</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">GSTIN</th>
              <th className="px-4 py-3 text-right">Payable Balance</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  <Truck className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                  No suppliers found.
                </td>
              </tr>
            ) : (
              filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-medium">
                    <Link href={`/suppliers/${s.id}`} className="text-blue-600 hover:underline">
                      {s.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {s.contact_person ? `${s.contact_person} · ` : ""}
                    {s.mobile ?? "-"}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{s.gstin ?? "-"}</td>
                  <td className="px-4 py-3 text-right font-semibold">
                    <span className={s.outstanding > 0 ? "text-red-600" : "text-slate-600"}>
                      {formatINR(s.outstanding)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1">
                      <Link href={`/suppliers/${s.id}`}>
                        <Button size="sm" variant="ghost" title="View Ledger">
                          <Eye className="h-4 w-4" />
                        </Button>
                      </Link>
                      <Button size="sm" variant="ghost" title="Edit" onClick={() => openEdit(s)}>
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
        {filtered.map((s) => (
          <Card key={s.id}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <Link href={`/suppliers/${s.id}`} className="font-semibold text-blue-600">
                  {s.name}
                </Link>
                <span className="font-semibold text-red-600">{formatINR(s.outstanding)}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{s.mobile ?? "No mobile"}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Supplier" : "Add Supplier"}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label required>Supplier / Company Name</Label>
              <Input autoFocus required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <Label>Contact Person</Label>
              <Input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} />
            </div>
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
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label>Opening Payable (₹)</Label>
              <Input
                type="number"
                step="0.01"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
              />
            </div>
            <div>
              <Label>Bank Name</Label>
              <Input value={bankName} onChange={(e) => setBankName(e.target.value)} />
            </div>
            <div>
              <Label>Account / IFSC</Label>
              <Input
                placeholder="A/C or IFSC"
                value={bankAccount}
                onChange={(e) => setBankAccount(e.target.value)}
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
              {saving ? "Saving..." : "Save Supplier"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
