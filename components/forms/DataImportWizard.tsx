"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { Upload, CheckCircle2, AlertCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";

type ImportTarget = "products" | "customers" | "suppliers";

export function DataImportWizard({ businessId }: { businessId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [target, setTarget] = React.useState<ImportTarget>("products");
  const [rows, setRows] = React.useState<Array<Record<string, string | number>>>([]);
  const [errors, setErrors] = React.useState<string[]>([]);
  const [importing, setImporting] = React.useState(false);
  const [summary, setSummary] = React.useState<string | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSummary(null);
    setErrors([]);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const parsed = XLSX.utils.sheet_to_json<Record<string, string | number>>(ws, {
          defval: "",
        });
        setRows(parsed);
      } catch {
        setErrors(["Could not read file. Please upload a valid .xlsx or .csv file."]);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function downloadTemplate() {
    let sample: Array<Record<string, string | number>> = [];
    if (target === "products") {
      sample = [
        {
          name: "Cotton Formal Shirt",
          article_number: "ART-101",
          sku: "CFS-M-WHT",
          size: "M",
          colour: "White",
          purchase_price: 450,
          selling_price: 799,
          mrp: 999,
          available_qty: 25,
          gst_rate: 5,
        },
      ];
    } else if (target === "customers") {
      sample = [
        {
          name: "Amit Traders",
          mobile: "9876543210",
          gstin: "",
          address: "Main Market",
          opening_balance: 0,
        },
      ];
    } else {
      sample = [
        {
          name: "Surat Textile Mills",
          contact_person: "Ramesh Bhai",
          mobile: "9825012345",
          gstin: "24ABCDE1234F1Z5",
          opening_balance: 0,
        },
      ];
    }
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, target);
    XLSX.writeFile(wb, `garment-manager-${target}-template.xlsx`);
  }

  async function runImport() {
    if (rows.length === 0) return;
    setImporting(true);
    setErrors([]);
    setSummary(null);

    const supabase = createClient();
    const rowErrors: string[] = [];
    let importedCount = 0;

    try {
      if (target === "customers") {
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const name = String(r.name || r.Name || "").trim();
          if (!name) {
            rowErrors.push(`Row ${i + 2}: Missing customer name`);
            continue;
          }
          const { error } = await supabase.from("customers").insert({
            business_id: businessId,
            name,
            mobile: String(r.mobile || r.Mobile || "").trim() || null,
            gstin: String(r.gstin || r.GSTIN || "").trim() || null,
            address: String(r.address || r.Address || "").trim() || null,
            opening_balance: Number(r.opening_balance || 0) || 0,
          });
          if (error) rowErrors.push(`Row ${i + 2}: ${error.message}`);
          else importedCount++;
        }
      } else if (target === "suppliers") {
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const name = String(r.name || r.Name || "").trim();
          if (!name) {
            rowErrors.push(`Row ${i + 2}: Missing supplier name`);
            continue;
          }
          const { error } = await supabase.from("suppliers").insert({
            business_id: businessId,
            name,
            contact_person: String(r.contact_person || "").trim() || null,
            mobile: String(r.mobile || r.Mobile || "").trim() || null,
            gstin: String(r.gstin || r.GSTIN || "").trim() || null,
            opening_balance: Number(r.opening_balance || 0) || 0,
          });
          if (error) rowErrors.push(`Row ${i + 2}: ${error.message}`);
          else importedCount++;
        }
      } else {
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const name = String(r.name || r.Product || "").trim();
          const sku = String(r.sku || r.SKU || `IMP-${Date.now()}-${i}`).trim();
          if (!name) {
            rowErrors.push(`Row ${i + 2}: Missing product name`);
            continue;
          }
          const { data: prod, error: pErr } = await supabase
            .from("products")
            .insert({
              business_id: businessId,
              name,
              article_number: String(r.article_number || "").trim() || null,
              gst_rate: Number(r.gst_rate ?? 5) || 0,
            })
            .select("id")
            .single();
          if (pErr) {
            rowErrors.push(`Row ${i + 2}: ${pErr.message}`);
            continue;
          }
          const qty = Number(r.available_qty || 0) || 0;
          const pPrice = Number(r.purchase_price || 0) || 0;
          const { error: vErr } = await supabase.from("product_variants").insert({
            business_id: businessId,
            product_id: prod.id,
            sku,
            size: String(r.size || "Free Size").trim(),
            colour: String(r.colour || "Default").trim(),
            purchase_price: pPrice,
            avg_cost_price: pPrice,
            selling_price: Number(r.selling_price || 0) || 0,
            mrp: Number(r.mrp || 0) || 0,
            available_qty: qty,
          });
          if (vErr) rowErrors.push(`Row ${i + 2} (${sku}): ${vErr.message}`);
          else importedCount++;
        }
      }

      setErrors(rowErrors);
      setSummary(`Imported ${importedCount} of ${rows.length} records.`);
      toast(`Imported ${importedCount} records`);
      router.refresh();
    } finally {
      setImporting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Data Import &amp; Desktop Migration</CardTitle>
        <CardDescription>
          Import products, customers, or suppliers from Excel (.xlsx) or CSV exported from your desktop app.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 items-end">
          <div>
            <Label>1. Select Data Type</Label>
            <Select value={target} onChange={(e) => setTarget(e.target.value as ImportTarget)}>
              <option value="products">Products &amp; Opening Stock</option>
              <option value="customers">Customers &amp; Opening Balances</option>
              <option value="suppliers">Suppliers &amp; Opening Balances</option>
            </Select>
          </div>
          <div>
            <Button type="button" variant="outline" onClick={downloadTemplate}>
              Download Sample Template
            </Button>
          </div>
        </div>

        <div>
          <Label>2. Upload Excel or CSV File</Label>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-blue-700 hover:file:bg-blue-100"
          />
        </div>

        {rows.length > 0 && (
          <div className="rounded-lg border border-slate-200 p-3 text-sm">
            <p className="font-medium mb-2">
              Preview: {rows.length} rows detected (showing first 5)
            </p>
            <div className="overflow-x-auto text-xs">
              <pre className="bg-slate-50 p-2 rounded">
                {JSON.stringify(rows.slice(0, 5), null, 2)}
              </pre>
            </div>
            <div className="mt-3">
              <Button type="button" disabled={importing} onClick={runImport}>
                <Upload className="h-4 w-4" />
                {importing ? "Importing..." : `Import ${rows.length} Records`}
              </Button>
            </div>
          </div>
        )}

        {summary && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{summary}</span>
          </div>
        )}

        {errors.length > 0 && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertCircle className="h-4 w-4" /> Some rows had errors:
            </div>
            {errors.slice(0, 10).map((err, i) => (
              <p key={i}>{err}</p>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
