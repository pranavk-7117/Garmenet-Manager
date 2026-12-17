"use client";

import * as React from "react";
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

const SIZE_BRACKETS = [
  { id: "28-46", label: "28–46", sizes: ["28", "30", "32", "34", "36", "38", "40", "42", "44", "46"] },
  { id: "xs-3xl", label: "XS–3XL", sizes: ["XS", "S", "M", "L", "XL", "2XL", "3XL"] },
  { id: "80-110", label: "80–110", sizes: ["80", "85", "90", "95", "100", "105", "110"] },
  { id: "free", label: "Free Size", sizes: ["Free Size"] },
  { id: "na", label: "NA", sizes: ["NA"] },
] as const;

const PRESET_COLOURS = ["Black", "Blue", "Grey", "Khaki", "White", "Navy", "Beige", "Brown", "Red", "Green", "NA"];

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
  const [availableQty, setAvailableQty] = React.useState("1");
  const [minStockLevel, setMinStockLevel] = React.useState("5");
  const [description, setDescription] = React.useState("");

  // Simplified Add Stock: Size Bracket + Colour-by-Colour Size Boxes
  const [sizeBracketId, setSizeBracketId] = React.useState<string>("28-46");
  const [bracketTouched, setBracketTouched] = React.useState(false);
  const [categoryTouched, setCategoryTouched] = React.useState(false);
  const [customSizes, setCustomSizes] = React.useState<string[]>([]);
  const [addingSize, setAddingSize] = React.useState(false);
  const [newSizeInput, setNewSizeInput] = React.useState("");
  const [addedColours, setAddedColours] = React.useState<string[]>(["Black"]);
  const [customColourInput, setCustomColourInput] = React.useState("");
  const [matrixQty, setMatrixQty] = React.useState<Record<string, number>>({});

  const activeBracketSizes = React.useMemo(() => {
    const base = SIZE_BRACKETS.find((b) => b.id === sizeBracketId)?.sizes ?? ["NA"];
    const merged: string[] = [...base];
    for (const cs of customSizes) {
      if (!merged.includes(cs)) merged.push(cs);
    }
    return merged;
  }, [sizeBracketId, customSizes]);

  function handleAddCustomSize() {
    const clean = newSizeInput.trim().toUpperCase();
    if (!clean) return;
    if (!activeBracketSizes.includes(clean)) {
      setCustomSizes((prev) => [...prev, clean]);
    }
    setNewSizeInput("");
    setAddingSize(false);
  }

  function addColourRow(col: string) {
    const clean = col.trim();
    if (!clean) return;
    if (!addedColours.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setAddedColours((prev) => [...prev, clean]);
    }
  }

  function removeColourRow(col: string) {
    if (addedColours.length <= 1) return;
    setAddedColours((prev) => prev.filter((c) => c !== col));
  }

  // Smart product suggestions from existing inventory
  const uniquePreviousProducts = React.useMemo(() => {
    const map = new Map<string, ProductVariant>();
    for (const v of variants) {
      const pName = v.products?.name;
      if (pName && !map.has(pName)) map.set(pName, v);
    }
    return Array.from(map.values());
  }, [variants]);

  const suggestions = React.useMemo(() => {
    const q = name.trim().toLowerCase();
    if (!q || editingVariant) return [];
    return uniquePreviousProducts
      .filter((v) => (v.products?.name ?? "").toLowerCase().includes(q))
      .slice(0, 5);
  }, [name, editingVariant, uniquePreviousProducts]);

  function inferBracketFromName(itemName: string): string | null {
    const q = itemName.trim().toLowerCase();
    if (!q) return null;
    // 1. Check previous products first
    const prev = uniquePreviousProducts.find((v) =>
      (v.products?.name ?? "").toLowerCase().includes(q)
    );
    if (prev) {
      const b = SIZE_BRACKETS.find((br) => (br.sizes as readonly string[]).includes(prev.size));
      if (b) return b.id;
    }
    // 2. Keyword fallback for new items
    if (/\b(underwear|brief|trunk|vest|baniyan|boxer|inner)\b/.test(q)) return "80-110";
    if (/\b(t-shirt|tshirt|tee|shirt|polo|kurta|top|hoodie|jacket|sweater)\b/.test(q)) return "xs-3xl";
    if (/\b(pant|trouser|jeans|denim|chinos|pyjama|lower|track)\b/.test(q)) return "28-46";
    if (/\b(saree|dupatta|stole|scarf|belt|cap|socks|handkerchief)\b/.test(q)) return "free";
    return null;
  }

  function handleItemNameChange(val: string) {
    setName(val);
    if (editingVariant) return;
    if (!bracketTouched) {
      const inferred = inferBracketFromName(val);
      if (inferred) setSizeBracketId(inferred);
    }
    if (!categoryTouched && val.trim().length >= 3) {
      const q = val.trim().toLowerCase();
      const prev = uniquePreviousProducts.find((v) =>
        (v.products?.name ?? "").toLowerCase().includes(q)
      );
      if (prev?.products?.category_id) {
        setCategoryId(prev.products.category_id);
      } else {
        const keywordToCategory: Array<[RegExp, string]> = [
          [/\b(t[\s-]*shirt|tshirt|tee)\b/, "t-shirt"],
          [/\bshirt\b/, "shirt"],
          [/\bjeans\b/, "jeans"],
          [/\btrack\b/, "track pant"],
          [/\b(pant|trouser|chinos)\b/, "pant"],
          [/\b(vest|baniyan)\b/, "vest"],
          [/\btowel\b/, "towel"],
          [/\b(underwear|brief|trunk)\b/, "underwear"],
          [/\bkurta\b/, "kurta"],
          [/\bshorts\b/, "shorts"],
          [/\bsaree\b/, "saree"],
        ];
        for (const [re, targetName] of keywordToCategory) {
          if (re.test(q)) {
            const cat = categories.find((c) => c.name.toLowerCase() === targetName);
            if (cat) setCategoryId(cat.id);
            break;
          }
        }
      }
    }
  }

  function applySuggestion(v: ProductVariant) {
    setName(v.products?.name ?? "");
    setArticleNumber(v.products?.article_number ?? "");
    if (v.products?.category_id) setCategoryId(v.products.category_id);
    setHsnCode(v.products?.hsn_code ?? "");
    setGstRate(String(v.products?.gst_rate ?? 0));
    setPurchasePrice(String(v.purchase_price));
    setSellingPrice(String(v.selling_price));
    setMrp(String(v.mrp || v.selling_price));
    const matchedBracket = SIZE_BRACKETS.find((b) =>
      (b.sizes as readonly string[]).includes(v.size)
    );
    if (matchedBracket) setSizeBracketId(matchedBracket.id);
  }

  function repeatLastProduct() {
    const latest = variants[0];
    if (!latest) {
      openNewForm();
      return;
    }
    openNewForm();
    applySuggestion(latest);
    setAddedColours([latest.colour || "Black"]);
    setSize(latest.size);
    setColour(latest.colour);
  }

  // Stock adjustment modal
  const [adjustVariant, setAdjustVariant] = React.useState<ProductVariant | null>(null);
  const [adjustQty, setAdjustQty] = React.useState("0");
  const [adjustReason, setAdjustReason] = React.useState("");

  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [photoModalOpen, setPhotoModalOpen] = React.useState(false);
  const [photoPreview, setPhotoPreview] = React.useState<string | null>(null);
  const [billRows, setBillRows] = React.useState<
    Array<{ name: string; qty: number; cost: number; sell: number }>
  >([{ name: "", qty: 1, cost: 0, sell: 0 }]);

  async function saveBillItems() {
    const valid = billRows.filter((r) => r.name.trim() && r.qty > 0);
    if (valid.length === 0) {
      toast("Enter at least one item from the bill", "error");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      let count = 0;
      for (let i = 0; i < valid.length; i++) {
        const r = valid[i];
        const { data: prod, error: pErr } = await supabase
          .from("products")
          .insert({ business_id: businessId, name: r.name.trim(), gst_rate: 0 })
          .select("id")
          .single();
        if (pErr) throw pErr;

        const code = `GM${Date.now().toString().slice(-5)}${i}`;
        const { data: variant, error: vErr } = await supabase
          .from("product_variants")
          .insert({
            business_id: businessId,
            product_id: prod.id,
            sku: code,
            barcode: code,
            size: "NA",
            colour: "NA",
            purchase_price: r.cost,
            avg_cost_price: r.cost,
            selling_price: r.sell || r.cost,
            mrp: r.sell || r.cost,
            available_qty: r.qty,
          })
          .select("id")
          .single();
        if (vErr) throw vErr;

        await supabase.from("stock_movements").insert({
          business_id: businessId,
          variant_id: variant.id,
          movement_type: "opening",
          quantity_change: r.qty,
          balance_after: r.qty,
          unit_cost: r.cost,
          reference_type: "bill_entry",
          reason: "Supplier bill quick entry",
        });
        count++;
      }
      toast(`Added ${count} item(s) from supplier bill!`);
      setPhotoModalOpen(false);
      setBillRows([{ name: "", qty: 1, cost: 0, sell: 0 }]);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save bill items", "error");
    } finally {
      setSaving(false);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function printSelectedLabels() {
    if (selectedIds.length === 0) {
      router.push("/inventory/labels");
      return;
    }
    router.push(`/inventory/labels?ids=${encodeURIComponent(selectedIds.join(","))}`);
  }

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
    setDescription("");
    setCategoryId(categories[0]?.id ?? "");
    setSupplierId("");
    setHsnCode("");
    setGstRate("0");
    setSku(`GM-${Date.now().toString().slice(-6)}`);
    setBarcode("");
    setSize("M");
    setColour("Black");
    setSizeBracketId("28-46");
    setBracketTouched(false);
    setCategoryTouched(false);
    setCustomSizes([]);
    setAddingSize(false);
    setNewSizeInput("");
    setAddedColours(["Black"]);
    setMatrixQty({});
    setPurchasePrice("");
    setSellingPrice("");
    setMrp("");
    setAvailableQty("1");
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
            description: description.trim() || null,
          })
          .select("id")
          .single();

        if (pErr) throw pErr;

        const pPrice = Number(purchasePrice) || 0;
        const sPrice = Number(sellingPrice) || 0;
        const combos = addedColours.flatMap((c) =>
          activeBracketSizes.map((s) => ({
            size: s,
            colour: c,
            qty: matrixQty[`${c}__${s}`] ?? 0,
          }))
        );

        const nonZeroCombos = combos.filter((c) => c.qty > 0);
        if (nonZeroCombos.length === 0) {
          toast("Enter quantity (at least 1) in one of the size boxes", "error");
          setSaving(false);
          return;
        }

        let createdCount = 0;
        for (let i = 0; i < nonZeroCombos.length; i++) {
          const combo = nonZeroCombos[i];
          const uniqueSuffix = `${Date.now().toString().slice(-5)}${i}`;
          const variantSku =
            nonZeroCombos.length === 1
              ? sku.trim()
              : `${sku.trim()}-${combo.size}-${combo.colour.slice(0, 3).toUpperCase()}-${i + 1}`;
          const variantBarcode =
            nonZeroCombos.length === 1 && barcode.trim()
              ? barcode.trim()
              : `GM${uniqueSuffix}`;

          const { data: variant, error: vErr } = await supabase
            .from("product_variants")
            .insert({
              business_id: businessId,
              product_id: prod.id,
              sku: variantSku,
              barcode: variantBarcode,
              size: combo.size,
              colour: combo.colour,
              purchase_price: pPrice,
              avg_cost_price: pPrice,
              selling_price: sPrice,
              mrp: Number(mrp) || sPrice,
              available_qty: combo.qty,
              min_stock_level: Number(minStockLevel) || 5,
            })
            .select("id")
            .single();

          if (vErr) throw vErr;

          if (combo.qty !== 0) {
            await supabase.from("stock_movements").insert({
              business_id: businessId,
              variant_id: variant.id,
              movement_type: "opening",
              quantity_change: combo.qty,
              balance_after: combo.qty,
              unit_cost: pPrice,
              reference_type: "opening",
              reason: "Opening stock on product creation",
            });
          }
          createdCount++;
        }
        toast(`Added ${createdCount} variant(s) to inventory`);
      }

      router.refresh();
      if (addAnother && !editingVariant) {
        setSku(`GM-${Date.now().toString().slice(-6)}`);
        setBarcode("");
        setMatrixQty({});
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
          <Button variant="outline" onClick={printSelectedLabels}>
            <Tag className="h-4 w-4" />
            {selectedIds.length > 0
              ? `Print Selected (${selectedIds.length})`
              : "Print Labels (TSC TE244)"}
          </Button>
          <Button variant="outline" onClick={() => setPhotoModalOpen(true)}>
            Photo / Bill Entry
          </Button>
          <Button variant="outline" onClick={repeatLastProduct}>
            Repeat Last Product
          </Button>
          <Button variant="outline" onClick={exportExcel}>
            <Download className="h-4 w-4" /> Export Excel
          </Button>
          <Button onClick={openNewForm}>
            <Plus className="h-4 w-4" /> Add Stock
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
        {role !== "employee" && (
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Stock Valuation (Cost)</p>
              <p className="mt-1 text-xl font-bold text-blue-600">{formatINR(totalValuation)}</p>
            </CardContent>
          </Card>
        )}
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
                <th className="px-3 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && selectedIds.length === filtered.length}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? filtered.map((v) => v.id) : [])
                    }
                    className="h-4 w-4"
                    aria-label="Select all"
                  />
                </th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">SKU / Article</th>
                <th className="px-4 py-3">Size / Colour</th>
                {role !== "employee" && <th className="px-4 py-3 text-right">Purchase</th>}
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
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(v.id)}
                          onChange={() => toggleSelect(v.id)}
                          className="h-4 w-4"
                        />
                      </td>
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
                      {role !== "employee" && (
                        <td className="px-4 py-3 text-right">{formatINR(v.purchase_price)}</td>
                      )}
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

      {/* Add / Edit Stock Modal */}
      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingVariant ? "Edit Product Variant" : "Add Stock"}
        variant={editingVariant ? "modal" : "fullscreen"}
        maxWidth="max-w-3xl"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label required>Item Name</Label>
            <Input
              autoFocus
              placeholder="e.g., Formal Pant - Armani"
              value={name}
              onChange={(e) => handleItemNameChange(e.target.value)}
            />
            {suggestions.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {suggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => applySuggestion(s)}
                    className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-100 cursor-pointer"
                  >
                    {s.products?.name} (CP: {formatINR(s.purchase_price, false)}, SP: {formatINR(s.selling_price, false)})
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <Label className="mb-0">Category</Label>
              <button
                type="button"
                onClick={async () => {
                  const catName = prompt("Enter new category name (e.g., Blazer, Socks):");
                  if (!catName || !catName.trim()) return;
                  const supabase = createClient();
                  const { data, error } = await supabase
                    .from("categories")
                    .insert({ business_id: businessId, name: catName.trim() })
                    .select("id")
                    .single();
                  if (error) {
                    toast(error.message, "error");
                    return;
                  }
                  setCategoryId(data.id);
                  setCategoryTouched(true);
                  toast(`Category "${catName.trim()}" added`);
                  router.refresh();
                }}
                className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
              >
                + Add Category
              </button>
            </div>
            <Select
              value={categoryId}
              onChange={(e) => {
                setCategoryTouched(true);
                setCategoryId(e.target.value);
              }}
            >
              <option value="">Select Category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label required>Cost Price (₹)</Label>
              <Input
                type="number"
                step="1"
                placeholder="e.g., 300"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
              />
            </div>
            <div>
              <Label required>Selling Price (₹)</Label>
              <Input
                type="number"
                step="1"
                placeholder="e.g., 500"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label>Description (Optional)</Label>
            <Input
              placeholder="Fabric, fit, brand notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div>
            <Label>Barcode (Optional — leave blank to auto-generate)</Label>
            <Input
              data-barcode-input="true"
              placeholder="Scan existing barcode or leave blank"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
          </div>

          {!editingVariant ? (
            <div className="sm:col-span-2 space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
              {/* Step 1: Size Bracket */}
              <div>
                <Label>1. Select Size Bracket</Label>
                <div className="flex flex-wrap gap-1.5">
                  {SIZE_BRACKETS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setBracketTouched(true);
                        setSizeBracketId(b.id);
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        sizeBracketId === b.id
                          ? "bg-blue-600 text-white"
                          : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Step 2: Add Colours */}
              <div>
                <Label>2. Select Colour(s) &amp; Enter Quantities</Label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {PRESET_COLOURS.map((c) => {
                    const active = addedColours.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => addColourRow(c)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                          active
                            ? "bg-slate-900 text-white"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        + {c}
                      </button>
                    );
                  })}
                  <div className="flex items-center gap-1">
                    <Input
                      placeholder="Other colour..."
                      value={customColourInput}
                      onChange={(e) => setCustomColourInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addColourRow(customColourInput);
                          setCustomColourInput("");
                        }
                      }}
                      className="h-7 w-28 text-xs bg-white"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => {
                        addColourRow(customColourInput);
                        setCustomColourInput("");
                      }}
                    >
                      Add
                    </Button>
                  </div>
                </div>

                {/* Colour rows with size quantity boxes */}
                <div className="space-y-2.5">
                  {addedColours.map((col) => (
                    <div
                      key={col}
                      className="rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold uppercase text-slate-800">{col}</span>
                        {addedColours.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeColourRow(col)}
                            className="text-xs text-red-600 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-end gap-2">
                        {activeBracketSizes.map((sz) => {
                          const key = `${col}__${sz}`;
                          return (
                            <div key={sz} className="flex flex-col items-center">
                              <span className="text-[11px] font-semibold text-slate-600 mb-0.5">
                                {sz}
                              </span>
                              <Input
                                type="number"
                                min={0}
                                placeholder="0"
                                value={matrixQty[key] || ""}
                                onChange={(e) =>
                                  setMatrixQty((p) => ({
                                    ...p,
                                    [key]: Math.max(0, Number(e.target.value) || 0),
                                  }))
                                }
                                className="h-9 w-16 text-center font-semibold"
                              />
                            </div>
                          );
                        })}
                        {addingSize ? (
                          <div className="flex items-center gap-1">
                            <Input
                              autoFocus
                              placeholder="Size"
                              value={newSizeInput}
                              onChange={(e) => setNewSizeInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleAddCustomSize();
                                }
                              }}
                              className="h-9 w-16 text-center text-xs"
                            />
                            <Button
                              type="button"
                              size="sm"
                              onClick={handleAddCustomSize}
                              className="h-9"
                            >
                              Add
                            </Button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setAddingSize(true)}
                            title="Add custom size"
                            className="flex h-9 w-10 items-center justify-center rounded-lg border border-dashed border-slate-300 text-base font-bold text-slate-600 hover:border-blue-600 hover:text-blue-600 cursor-pointer"
                          >
                            +
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div>
                <Label required>Size</Label>
                <Input value={size} onChange={(e) => setSize(e.target.value)} />
              </div>
              <div>
                <Label required>Colour</Label>
                <Input value={colour} onChange={(e) => setColour(e.target.value)} />
              </div>
            </>
          )}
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
            {saving ? "Saving..." : "Save Stock"}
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
      {/* Photo / Supplier Invoice Assisted Entry */}
      <Dialog
        open={photoModalOpen}
        onClose={() => setPhotoModalOpen(false)}
        title="Photo / Supplier Bill Entry"
        description="Upload or snap a supplier bill on the left and enter all items on the right."
        variant="fullscreen"
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setPhotoPreview(URL.createObjectURL(file));
                }}
                className="block text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-blue-700"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setBillRows([
                    { name: "1.4 Print D/B", qty: 5, cost: 315, sell: 450 },
                    { name: "350 Printed Polar", qty: 10, cost: 150, sell: 250 },
                    { name: "4X6 Chatai", qty: 4, cost: 80, sell: 130 },
                  ])
                }
              >
                Load Sample Bill (GTL)
              </Button>
            </div>
            {photoPreview ? (
              <div className="rounded-xl border border-slate-200 p-2 bg-slate-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoPreview} alt="Supplier bill preview" className="max-h-[65vh] mx-auto rounded" />
              </div>
            ) : (
              <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-500">
                Upload a supplier bill photo to view it side-by-side here
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="mb-0">Bill Items</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setBillRows((p) => [...p, { name: "", qty: 1, cost: 0, sell: 0 }])
                }
              >
                <Plus className="h-4 w-4" /> Add Row
              </Button>
            </div>
            <div className="space-y-2">
              {billRows.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-end rounded-lg border border-slate-200 p-2.5"
                >
                  <div className="col-span-5">
                    <Label className="text-xs">Item Name</Label>
                    <Input
                      placeholder="e.g., Uno Golden D/B"
                      value={row.name}
                      onChange={(e) =>
                        setBillRows((p) =>
                          p.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                        )
                      }
                    />
                  </div>
                  <div className="col-span-2">
                    <Label className="text-xs">Qty</Label>
                    <Input
                      type="number"
                      min={1}
                      value={row.qty}
                      onChange={(e) =>
                        setBillRows((p) =>
                          p.map((x, i) =>
                            i === idx ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x
                          )
                        )
                      }
                    />
                  </div>
                  <div className="col-span-2">
                    <Label className="text-xs">Cost ₹</Label>
                    <Input
                      type="number"
                      value={row.cost}
                      onChange={(e) =>
                        setBillRows((p) =>
                          p.map((x, i) => (i === idx ? { ...x, cost: Number(e.target.value) || 0 } : x))
                        )
                      }
                    />
                  </div>
                  <div className="col-span-2">
                    <Label className="text-xs">Sell ₹</Label>
                    <Input
                      type="number"
                      value={row.sell}
                      onChange={(e) =>
                        setBillRows((p) =>
                          p.map((x, i) => (i === idx ? { ...x, sell: Number(e.target.value) || 0 } : x))
                        )
                      }
                    />
                  </div>
                  <div className="col-span-1">
                    {billRows.length > 1 && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="text-red-600"
                        onClick={() => setBillRows((p) => p.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <Button variant="outline" onClick={() => setPhotoModalOpen(false)}>
                Cancel
              </Button>
              <Button disabled={saving} onClick={saveBillItems}>
                {saving ? "Saving..." : "Save All Bill Items to Stock"}
              </Button>
            </div>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
