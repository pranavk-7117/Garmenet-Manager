"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Printer, Download, Search, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import {
  LABEL_PRESETS,
  type LabelPresetId,
  type PrintableLabelItem,
  generateTspl2UpCommands,
  getCode128Bars,
  encodeCostPrice,
  shortenLabelName,
  shortenShopName,
} from "@/lib/utilities/barcode";
import { formatINR } from "@/lib/utilities/format";
import type { ProductVariant } from "@/types/database";

function Code128Svg({ value }: { value: string }) {
  const { bars, totalWidth } = React.useMemo(() => getCode128Bars(value), [value]);
  return (
    <svg
      viewBox={`0 0 ${totalWidth} 36`}
      className="h-8 w-full"
      preserveAspectRatio="none"
      aria-label={`Barcode ${value}`}
    >
      <rect x="0" y="0" width={totalWidth} height="36" fill="#ffffff" />
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y="0" width={b.w} height="36" fill="#000000" />
      ))}
    </svg>
  );
}

export function BarcodeLabelPrinter({
  shopName,
  variants,
  preselectedIds = [],
}: {
  shopName: string;
  variants: ProductVariant[];
  preselectedIds?: string[];
}) {
  const { toast } = useToast();
  const [printingDirect, setPrintingDirect] = React.useState(false);
  const [presetId, setPresetId] = React.useState<LabelPresetId>("36x25_2up");
  const [search, setSearch] = React.useState("");
  const [labelShopName, setLabelShopName] = React.useState(() => shortenShopName(shopName));
  const [customNames, setCustomNames] = React.useState<Record<string, string>>({});
  const [copiesMap, setCopiesMap] = React.useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    if (preselectedIds.length > 0) {
      variants.forEach((v) => {
        if (preselectedIds.includes(v.id)) {
          initial[v.id] = Math.max(1, v.available_qty);
        }
      });
    } else {
      variants.slice(0, 2).forEach((v) => {
        initial[v.id] = Math.max(1, Math.min(2, v.available_qty || 1));
      });
    }
    return initial;
  });

  const preset = LABEL_PRESETS[presetId];
  const totalPageWidthMm = preset.labelWidthMm * 2 + preset.horizontalGapMm;

  const filteredVariants = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return variants;
    return variants.filter(
      (v) =>
        (v.products?.name ?? "").toLowerCase().includes(q) ||
        v.sku.toLowerCase().includes(q) ||
        (v.barcode ?? "").toLowerCase().includes(q) ||
        (v.products?.article_number ?? "").toLowerCase().includes(q)
    );
  }, [variants, search]);

  const printableLabels: PrintableLabelItem[] = React.useMemo(() => {
    const items: PrintableLabelItem[] = [];
    for (const v of variants) {
      const count = copiesMap[v.id] ?? 0;
      for (let i = 0; i < count; i++) {
        items.push({
          barcodeValue: v.barcode || v.sku,
          sku: v.sku,
          productName: customNames[v.id] ?? shortenLabelName(v.products?.name ?? "Garment"),
          size: v.size,
          colour: v.colour,
          price: Number(v.selling_price),
          mrp: Number(v.mrp),
          costPrice: Number(v.purchase_price),
          shopName: labelShopName,
        });
      }
    }
    return items;
  }, [variants, copiesMap, customNames, labelShopName]);

  const rows2Up = React.useMemo(() => {
    const pairs: PrintableLabelItem[][] = [];
    for (let i = 0; i < printableLabels.length; i += 2) {
      pairs.push(printableLabels.slice(i, i + 2));
    }
    return pairs;
  }, [printableLabels]);

  function setCopies(id: string, val: number) {
    setCopiesMap((prev) => ({
      ...prev,
      [id]: Math.max(0, Math.min(500, Math.floor(val || 0))),
    }));
  }

  function fillByStock() {
    const next: Record<string, number> = {};
    for (const v of filteredVariants) {
      if (v.available_qty > 0) next[v.id] = v.available_qty;
    }
    setCopiesMap(next);
  }

  function downloadTspl() {
    if (printableLabels.length === 0) return;
    const tspl = generateTspl2UpCommands(printableLabels, preset);
    const blob = new Blob([tspl], { type: "text/plain;charset=ascii" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tsc-te244-${presetId}-${printableLabels.length}-labels.prn`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function printDirectToTsc() {
    if (printableLabels.length === 0) return;
    setPrintingDirect(true);
    try {
      const tspl = generateTspl2UpCommands(printableLabels, preset);
      const res = await fetch("/api/print-labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tspl, printerName: "TSC TE244" }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to send to TSC TE244");
      }
      toast(`Sent ${printableLabels.length} label(s) directly to TSC TE244!`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Print failed", "error");
    } finally {
      setPrintingDirect(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Dynamic @page size for TSC TE244 2-UP Thermal Roll */}
      <style jsx global>{`
        @media print {
          @page {
            size: ${totalPageWidthMm}mm ${preset.labelHeightMm}mm;
            margin: 0;
          }
          .label-2up-row {
            page-break-after: always;
            break-after: page;
          }
          .label-2up-row:last-child {
            page-break-after: auto;
            break-after: auto;
          }
        }
      `}</style>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/inventory" className="rounded-lg p-2 hover:bg-slate-100">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold">Barcode Label Printing (TSC TE244)</h1>
            <p className="text-sm text-slate-500">
              203 DPI · 2-UP USB Thermal Printer · Scannable by iBall WBS-650MV
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={printableLabels.length === 0}
            onClick={downloadTspl}
          >
            <Download className="h-4 w-4" /> Download .prn
          </Button>
          <Button
            variant="outline"
            disabled={printableLabels.length === 0}
            onClick={() => window.print()}
          >
            <Printer className="h-4 w-4" /> Browser Print
          </Button>
          <Button
            variant="success"
            disabled={printableLabels.length === 0 || printingDirect}
            onClick={printDirectToTsc}
          >
            <Printer className="h-4 w-4" />
            {printingDirect
              ? "Sending..."
              : `Print Directly to TSC TE244 (${printableLabels.length})`}
          </Button>
        </div>
      </div>

      {/* Printer & Roll Config */}
      <Card className="no-print">
        <CardHeader>
          <CardTitle>Printer &amp; Label Roll Settings</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3 items-end">
          <div>
            <Label>Label Roll Size &amp; Layout (TSC TE244 · 203 DPI)</Label>
            <Select
              value={presetId}
              onChange={(e) => setPresetId(e.target.value as LabelPresetId)}
            >
              <option value="36x25_2up">{LABEL_PRESETS["36x25_2up"].name}</option>
              <option value="38x25_2up">{LABEL_PRESETS["38x25_2up"].name}</option>
            </Select>
          </div>
          <div>
            <Label>Shop Name on Label (Short)</Label>
            <Input
              value={labelShopName}
              onChange={(e) => setLabelShopName(e.target.value.toUpperCase().slice(0, 18))}
              placeholder="e.g., SANJAY DS"
            />
          </div>
          <div className="text-xs text-slate-600 rounded-lg bg-slate-50 p-3 border border-slate-200">
            <strong>2-UP Roll:</strong> {totalPageWidthMm} × {preset.labelHeightMm} mm (Gap 3 mm).
            Click <strong>Print Directly to TSC TE244</strong> for instant USB printing.
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Variant Selection */}
        <Card className="no-print">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>1. Select Garments &amp; Label Copies</CardTitle>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={fillByStock}>
                Match Current Stock
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCopiesMap({})}>
                Clear
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Filter by product, SKU, barcode..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {filteredVariants.length === 0 ? (
                <p className="p-6 text-center text-sm text-slate-500">
                  No variants found. Add products in Inventory first.
                </p>
              ) : (
                filteredVariants.map((v) => (
                  <div key={v.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <Input
                        value={customNames[v.id] ?? shortenLabelName(v.products?.name ?? "Garment")}
                        onChange={(e) =>
                          setCustomNames((p) => ({ ...p, [v.id]: e.target.value.slice(0, 20) }))
                        }
                        title="Label name (auto-shortened — edit if needed)"
                        className="h-7 text-xs font-semibold mb-1"
                      />
                      <p className="text-xs text-slate-500 truncate">
                        {v.barcode || v.sku} · {v.size}/{v.colour} · {formatINR(v.selling_price, false)} (Stock: {v.available_qty})
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs text-slate-500">Qty:</span>
                      <Input
                        type="number"
                        min={0}
                        max={500}
                        value={copiesMap[v.id] ?? 0}
                        onChange={(e) => setCopies(v.id, Number(e.target.value))}
                        className="h-8 w-20 text-center"
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        {/* Right: Live 2-UP Preview & Print Area */}
        <Card>
          <CardHeader className="no-print">
            <CardTitle className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-blue-600" />
              2. 2-UP Label Preview ({printableLabels.length} labels / {rows2Up.length} rows)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {rows2Up.length === 0 ? (
              <p className="no-print py-12 text-center text-sm text-slate-500">
                Enter label quantities on the left to preview 2-UP tags.
              </p>
            ) : (
              <div className="flex flex-col items-center gap-3">
                {rows2Up.map((pair, rIdx) => (
                  <div
                    key={rIdx}
                    className="label-2up-row flex bg-white text-black"
                    style={{
                      width: `${totalPageWidthMm}mm`,
                      height: `${preset.labelHeightMm}mm`,
                      gap: `${preset.horizontalGapMm}mm`,
                    }}
                  >
                    {pair.map((lbl, cIdx) => {
                      const costCode = encodeCostPrice(lbl.costPrice);
                      return (
                        <div
                          key={cIdx}
                          className="flex flex-col justify-between overflow-hidden border border-dashed border-slate-300 print:border-0 px-1.5 py-0.5 leading-tight"
                          style={{
                            width: `${preset.labelWidthMm}mm`,
                            height: `${preset.labelHeightMm}mm`,
                          }}
                        >
                          {/* Top: Shop Name */}
                          <p className="truncate text-[7px] font-bold uppercase tracking-tight leading-none">
                            {lbl.shopName}
                          </p>

                          {/* Middle: Barcode + Vertical Encoded Cost Price on Right */}
                          <div className="flex items-center gap-0.5 my-0.5">
                            <div className="flex-1 min-w-0">
                              <Code128Svg value={lbl.barcodeValue} />
                            </div>
                            {costCode && (
                              <span
                                className="font-mono text-[6px] font-bold text-black leading-none select-none shrink-0"
                                style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
                              >
                                {costCode}
                              </span>
                            )}
                          </div>

                          {/* Bottom: Barcode #, Product + Size, Colour, Selling Price */}
                          <div className="text-[6.5px] leading-tight space-y-0">
                            <p className="font-mono text-[6.5px] leading-none">{lbl.barcodeValue}</p>
                            <div className="flex items-baseline justify-between gap-1">
                              <span className="truncate font-semibold uppercase">{lbl.productName}</span>
                              <span className="shrink-0 text-[9px] font-bold leading-none">{lbl.size}</span>
                            </div>
                            <div className="flex items-baseline justify-between gap-1">
                              <span className="truncate uppercase text-slate-800">{lbl.colour}</span>
                              <span className="shrink-0 text-[9.5px] font-extrabold leading-none">
                                {formatINR(lbl.price, false)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
