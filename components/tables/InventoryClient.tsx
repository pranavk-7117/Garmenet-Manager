"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import {
  Plus,
  Search,
  Download,
  SlidersHorizontal,
  Edit,
  Trash2,
  History,
  AlertTriangle,
  Package,
  Tag,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useBarcodeScanner, playScanBeep } from "@/hooks/useBarcodeScanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatINR, formatDateIN } from "@/lib/utilities/format";
import type { Category, ProductVariant, Supplier, UserRole } from "@/types/database";

interface InventoryClientProps {
  businessId: string;
  role: UserRole;
  initialVariants: ProductVariant[];
  categories: Category[];
  suppliers: Supplier[];
  initialQuery?: string;
  initialFilter?: string;
  initialAction?: string;
}

export function InventoryClient({
  businessId,
  role,
  initialVariants,
  categories,
  suppliers,
  initialQuery = "",
  initialFilter = "all",
  initialAction,
}: InventoryClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const variants = initialVariants;
  const [search, setSearch] = React.useState(initialQuery);
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [stockFilter, setStockFilter] = React.useState(initialFilter);

  // Add/Edit Product Modal
  const [formOpen, setFormOpen] = React.useState(initialAction === "new");
  const [editingVariant, setEditingVariant] = React.useState<ProductVariant | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Product form fields
  const [name, setName] = React.useState("");
  const [articleNumber, setArticleNumber] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [supplierId, setSupplierId] = React.useState("");
  const [hsnCode, setHsnCode] = React.useState("");
  const [gstRate, setGstRate] = React.useState("5");
  const [sku, setSku] = React.useState("");
  const [barcode, setBarcode] = React.useState("");
  const [size, setSize] = React.useState("M");
  const [colour, setColour] = React.useState("Black");
  const [purchasePrice, setPurchasePrice] = React.useState("0");
  const [sellingPrice, setSellingPrice] = React.useState("0");
  const [mrp, setMrp] = React.useState("0");
  const [availableQty, setAvailableQty] = React.useState("0");
  const [minStockLevel, setMinStockLevel] = React.useState("5");

  // Stock adjustment modal
  const [adjustVariant, setAdjustVariant] = React.useState<ProductVariant | null>(null);
  const [adjustQty, setAdjustQty] = React.useState("0");
  const [adjustReason, setAdjustReason] = React.useState("");

  // Movement history drawer
  const [historyVariant, setHistoryVariant] = React.useState<ProductVariant | null>(null);
  const [movements, setMovements] = React.useState<
    Array<{
      id: string;
      movement_type: string;
      quantity_change: number;
      balance_after: number;
      reason: string | null;
      created_at: string;
    }>
  >([]);

  useBarcodeScanner({
    enabled: !formOpen && !adjustVariant && !historyVariant,
    onScan: (code) => {
      playScanBeep(true);
      setSearch(code);
    },
  });

  function openNewForm() {
    setEditingVariant(null);
    setName("");
    setArticleNumber("");
    setCategoryId(categories[0]?.id ?? "");
    setSupplierId("");
    setHsnCode(categories[0]?.hsn_code ?? "6205");
    setGstRate(String(categories[0]?.default_gst_rate ?? 5));
    setSku(`GM-${Date.now().toString().slice(-6)}`);
    setBarcode("");
    setSize("M");
    setColour("Black");
    setPurchasePrice("0");
    setSellingPrice("0");
    setMrp("0");
    setAvailableQty("0");
    setMinStockLevel("5");
    setFormOpen(true);
  }

  function openEditForm(v: ProductVariant) {
    setEditingVariant(v);
    setName(v.products?.name ?? "");
    setArticleNumber(v.products?.article_number ?? "");
    setCategoryId("");
    setSupplierId("");
    setHsnCode(v.products?.hsn_code ?? "");
    setGstRate(String(v.products?.gst_rate ?? 5));
    setSku(v.sku);
    setBarcode(v.barcode ?? "");
    setSize(v.size);
    setColour(v.colour);
    setPurchasePrice(String(v.purchase_price));
    setSellingPrice(String(v.selling_price));
    setMrp(String(v.mrp));
    setAvailableQty(String(v.available_qty));
    setMinStockLevel(String(v.min_stock_level));
    setFormOpen(true);
  }

  async function handleSaveProduct(addAnother = false) {
    if (!name.trim() || !sku.trim()) {
      toast("Product name and SKU are required", "error");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      if (editingVariant) {
        await supabase
          .from("products")
          .update({
            name: name.trim(),
            article_number: articleNumber.trim() || null,
            hsn_code: hsnCode.trim() || null,
            gst_rate: Number(gstRate) || 0,
          })
          .eq("id", editingVariant.product_id);

        const { error: vErr } = await supabase
          .from("product_variants")
          .update({
            sku: sku.trim(),
            barcode: barcode.trim() || null,
            size: size.trim(),
            colour: colour.trim(),
            purchase_price: Number(purchasePrice) || 0,
            selling_price: Number(sellingPrice) || 0,
            mrp: Number(mrp) || 0,
            min_stock_level: Number(minStockLevel) || 0,
          })
          .eq("id", editingVariant.id);

        if (vErr) throw vErr;
        toast("Product updated");
      } else {
        const { data: prod, error: pErr } = await supabase
          .from("products")
          .insert({
            business_id: businessId,
            name: name.trim(),
            article_number: articleNumber.trim() || null,
            category_id: categoryId || null,
            supplier_id: supplierId || null,
            hsn_code: hsnCode.trim() || null,
            gst_rate: Number(gstRate) || 0,
          })
          .select("id")
          .single();

        if (pErr) throw pErr;

        const qty = Number(availableQty) || 0;
        const pPrice = Number(purchasePrice) || 0;

        const { data: variant, error: vErr } = await supabase
          .from("product_variants")
          .insert({
            business_id: businessId,
            product_id: prod.id,
            sku: sku.trim(),
            barcode: barcode.trim() || null,
            size: size.trim(),
            colour: colour.trim(),
            purchase_price: pPrice,
            avg_cost_price: pPrice,
            selling_price: Number(sellingPrice) || 0,
            mrp: Number(mrp) || 0,
            available_qty: qty,
            min_stock_level: Number(minStockLevel) || 5,
          })
          .select("id")
          .single();

        if (vErr) throw vErr;

        if (qty !== 0) {
          await supabase.from("stock_movements").insert({
            business_id: businessId,
            variant_id: variant.id,
            movement_type: "opening",
            quantity_change: qty,
            balance_after: qty,
            unit_cost: pPrice,
            reference_type: "opening",
            reason: "Opening stock on product creation",
          });
        }
        toast("Product added to inventory");
      }

      router.refresh();
      if (addAnother && !editingVariant) {
        setSku(`GM-${Date.now().toString().slice(-6)}`);
        setBarcode("");
        setAvailableQty("0");
      } else {
        setFormOpen(false);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save product", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleAdjustStock(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustVariant) return;
    const change = Number(adjustQty);
    if (!Number.isInteger(change) || change === 0) {
      toast("Enter a non-zero integer quantity (+ or -)", "error");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("adjust_stock_tx", {
        p_business_id: businessId,
        p_variant_id: adjustVariant.id,
        p_quantity_change: change,
        p_reason: adjustReason.trim() || "Manual adjustment",
      });
      if (error) throw error;
      toast("Stock adjusted successfully");
      setAdjustVariant(null);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to adjust stock", "error");
    } finally {
      setSaving(false);
    }
  }

  async function openHistory(v: ProductVariant) {
    setHistoryVariant(v);
    const supabase = createClient();
    const { data } = await supabase
      .from("stock_movements")
      .select("id, movement_type, quantity_change, balance_after, reason, created_at")
      .eq("variant_id", v.id)
      .order("created_at", { ascending: false })
      .limit(30);
    setMovements(data ?? []);
  }

  async function handleArchive(v: ProductVariant) {
    if (!confirm(`Archive "${v.products?.name} (${v.size}/${v.colour})"?`)) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("product_variants")
      .update({ is_archived: true })
      .eq("id", v.id);
    if (error) {
      toast(error.message, "error");
      return;
    }
    toast("Product variant archived");
    router.refresh();
  }

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return variants.filter((v) => {
      if (stockFilter === "low_stock" && v.available_qty > v.min_stock_level) return false;
      if (stockFilter === "out_of_stock" && v.available_qty > 0) return false;
      if (categoryFilter !== "all" && v.products?.categories?.name !== categoryFilter) return false;
      if (!q) return true;
      return (
        (v.products?.name ?? "").toLowerCase().includes(q) ||
        (v.products?.article_number ?? "").toLowerCase().includes(q) ||
        v.sku.toLowerCase().includes(q) ||
        (v.barcode ?? "").toLowerCase().includes(q) ||
        v.size.toLowerCase().includes(q) ||
        v.colour.toLowerCase().includes(q)
      );
    });
  }, [variants, search, stockFilter, categoryFilter]);

  const totalQty = filtered.reduce((s, v) => s + v.available_qty, 0);
  const totalValuation = filtered.reduce((s, v) => {
    const cost = Number(v.avg_cost_price) > 0 ? Number(v.avg_cost_price) : Number(v.purchase_price);
    return s + Math.max(0, v.available_qty) * cost;
  }, 0);

  function exportExcel() {
    const rows = filtered.map((v) => ({
      Product: v.products?.name ?? "",
      ArticleNo: v.products?.article_number ?? "",
      Category: v.products?.categories?.name ?? "",
      SKU: v.sku,
      Barcode: v.barcode ?? "",
      Size: v.size,
      Colour: v.colour,
      Stock: v.available_qty,
      MinStock: v.min_stock_level,
      PurchasePrice: v.purchase_price,
      AvgCost: v.avg_cost_price,
      SellingPrice: v.selling_price,
      MRP: v.mrp,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Stock");
    XLSX.writeFile(wb, "garment-stock-report.xlsx");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Inventory</h1>
          <p className="text-sm text-slate-500">
            Manage garments, size/colour variants, stock levels, and valuation
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/inventory/labels">
            <Button variant="outline">
              <Tag className="h-4 w-4" /> Print Labels (TSC TE244)
            </Button>
          </Link>
          <Button variant="outline" onClick={exportExcel}>
            <Download className="h-4 w-4" /> Export Excel
          </Button>
          <Button onClick={openNewForm}>
            <Plus className="h-4 w-4" /> Add Product
          </Button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Variants Shown</p>
            <p className="mt-1 text-xl font-bold">{filtered.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Total Pieces</p>
            <p className="mt-1 text-xl font-bold">{totalQty}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Stock Valuation (Cost)</p>
            <p className="mt-1 text-xl font-bold text-blue-600">{formatINR(totalValuation)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Low Stock Items</p>
            <p className="mt-1 text-xl font-bold text-amber-600">
              {variants.filter((v) => v.available_qty <= v.min_stock_level).length}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search by product name, article #, SKU, barcode, size, colour..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="sm:w-44"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>{c.name}</option>
          ))}
        </Select>
        <Select
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value)}
          className="sm:w-44"
        >
          <option value="all">All Stock Levels</option>
          <option value="low_stock">Low Stock</option>
          <option value="out_of_stock">Out of Stock</option>
        </Select>
      </div>

      {/* Desktop Table */}
      <Card className="hidden md:block overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">SKU / Article</th>
                <th className="px-4 py-3">Size / Colour</th>
                <th className="px-4 py-3 text-right">Purchase</th>
                <th className="px-4 py-3 text-right">Selling</th>
                <th className="px-4 py-3 text-right">Stock</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    <Package className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                    No products match your filter. Click &ldquo;Add Product&rdquo; to add garments.
                  </td>
                </tr>
              ) : (
                filtered.map((v) => {
                  const isLow = v.available_qty <= v.min_stock_level;
                  return (
                    <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {v.products?.name}
                        </p>
                        <p className="text-xs text-slate-500">{v.products?.categories?.name ?? "Uncategorized"}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-medium">{v.sku}</p>
                        {v.products?.article_number && (
                          <p className="text-xs text-slate-500">Art: {v.products.article_number}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge>{v.size}</Badge> <span className="text-slate-600">{v.colour}</span>
                      </td>
                      <td className="px-4 py-3 text-right">{formatINR(v.purchase_price)}</td>
                      <td className="px-4 py-3 text-right font-medium">{formatINR(v.selling_price)}</td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            v.available_qty <= 0
                              ? "bg-red-100 text-red-700"
                              : isLow
                              ? "bg-amber-100 text-amber-700"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {isLow && <AlertTriangle className="h-3 w-3" />}
                          {v.available_qty}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Adjust Stock"
                            onClick={() => {
                              setAdjustVariant(v);
                              setAdjustQty("0");
                              setAdjustReason("");
                            }}
                          >
                            <SlidersHorizontal className="h-4 w-4" />
                          </Button>
                          <Button size="sm" variant="ghost" title="Stock History" onClick={() => openHistory(v)}>
                            <History className="h-4 w-4" />
                          </Button>
                          <Button size="sm" variant="ghost" title="Edit" onClick={() => openEditForm(v)}>
                            <Edit className="h-4 w-4" />
                          </Button>
                          {role === "owner" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Archive"
                              onClick={() => handleArchive(v)}
                              className="text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {filtered.map((v) => (
          <Card key={v.id}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold">{v.products?.name}</p>
                  <p className="text-xs text-slate-500">
                    {v.sku} · {v.size} / {v.colour}
                  </p>
                </div>
                <Badge variant={v.available_qty <= v.min_stock_level ? "warning" : "success"}>
                  {v.available_qty} pcs
                </Badge>
              </div>
              <div className="mt-3 flex items-center justify-between text-sm">
                <span className="text-slate-500">Sell: <strong className="text-slate-900">{formatINR(v.selling_price)}</strong></span>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => setAdjustVariant(v)}>
                    Adjust
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => openEditForm(v)}>
                    <Edit className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Add / Edit Product Modal */}
      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingVariant ? "Edit Product Variant" : "Add New Garment Product"}
        maxWidth="max-w-2xl"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label required>Product Name</Label>
            <Input
              autoFocus
              placeholder="e.g., Cotton Formal Shirt"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <Label>Article / Design Number</Label>
            <Input
              placeholder="e.g., ART-104"
              value={articleNumber}
              onChange={(e) => setArticleNumber(e.target.value)}
            />
          </div>
          <div>
            <Label>Category</Label>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Select Category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label required>SKU</Label>
            <Input value={sku} onChange={(e) => setSku(e.target.value)} />
          </div>
          <div>
            <Label>Barcode (Scan with iBall WBS-650MV)</Label>
            <Input
              data-barcode-input="true"
              placeholder="Scan or type barcode"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
          </div>
          <div>
            <Label required>Size</Label>
            <Input placeholder="S, M, L, XL, 32" value={size} onChange={(e) => setSize(e.target.value)} />
          </div>
          <div>
            <Label required>Colour</Label>
            <Input placeholder="White, Navy, Black" value={colour} onChange={(e) => setColour(e.target.value)} />
          </div>
          <div>
            <Label>Purchase Price (₹)</Label>
            <Input type="number" step="0.01" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} />
          </div>
          <div>
            <Label required>Selling Price (₹)</Label>
            <Input type="number" step="0.01" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} />
          </div>
          <div>
            <Label>MRP (₹)</Label>
            <Input type="number" step="0.01" value={mrp} onChange={(e) => setMrp(e.target.value)} />
          </div>
          <div>
            <Label>GST Rate (%)</Label>
            <Input type="number" step="0.01" value={gstRate} onChange={(e) => setGstRate(e.target.value)} />
          </div>
          {!editingVariant && (
            <div>
              <Label>Opening Stock Qty</Label>
              <Input type="number" value={availableQty} onChange={(e) => setAvailableQty(e.target.value)} />
            </div>
          )}
          <div>
            <Label>Low Stock Alert Level</Label>
            <Input type="number" value={minStockLevel} onChange={(e) => setMinStockLevel(e.target.value)} />
          </div>
          <div>
            <Label>HSN Code</Label>
            <Input value={hsnCode} onChange={(e) => setHsnCode(e.target.value)} />
          </div>
          <div>
            <Label>Default Supplier</Label>
            <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">None</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setFormOpen(false)}>
            Cancel
          </Button>
          {!editingVariant && (
            <Button variant="secondary" disabled={saving} onClick={() => handleSaveProduct(true)}>
              Save &amp; Add Another
            </Button>
          )}
          <Button disabled={saving} onClick={() => handleSaveProduct(false)}>
            {saving ? "Saving..." : "Save Product"}
          </Button>
        </div>
      </Dialog>

      {/* Stock Adjustment Modal */}
      <Dialog
        open={!!adjustVariant}
        onClose={() => setAdjustVariant(null)}
        title="Manual Stock Adjustment"
        description={
          adjustVariant
            ? `${adjustVariant.products?.name} (${adjustVariant.size}/${adjustVariant.colour}) — Current: ${adjustVariant.available_qty}`
            : undefined
        }
      >
        <form onSubmit={handleAdjustStock} className="space-y-4">
          <div>
            <Label required>Quantity Change (+ to add, - to deduct)</Label>
            <Input
              type="number"
              autoFocus
              required
              placeholder="e.g., 10 or -2"
              value={adjustQty}
              onChange={(e) => setAdjustQty(e.target.value)}
            />
          </div>
          <div>
            <Label required>Reason</Label>
            <Input
              required
              placeholder="e.g., Physical count correction, Damaged piece"
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAdjustVariant(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              Update Stock
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Stock Movement History Drawer */}
      <Dialog
        open={!!historyVariant}
        onClose={() => setHistoryVariant(null)}
        title="Stock Movement History"
        description={historyVariant ? `${historyVariant.products?.name} (${historyVariant.sku})` : undefined}
        variant="drawer"
      >
        {movements.length === 0 ? (
          <p className="text-sm text-slate-500">No stock movements recorded yet.</p>
        ) : (
          <div className="space-y-2.5">
            {movements.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm"
              >
                <div>
                  <p className="font-medium capitalize">{m.movement_type.replace("_", " ")}</p>
                  <p className="text-xs text-slate-500">{m.reason ?? "-"}</p>
                  <p className="text-[11px] text-slate-400">{formatDateIN(m.created_at)}</p>
                </div>
                <div className="text-right">
                  <p
                    className={`font-semibold ${
                      m.quantity_change > 0 ? "text-emerald-600" : "text-red-600"
                    }`}
                  >
                    {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                  </p>
                  <p className="text-xs text-slate-500">Bal: {m.balance_after}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Dialog>
    </div>
  );
}
