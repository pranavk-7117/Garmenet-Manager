"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { DataImportWizard } from "@/components/forms/DataImportWizard";
import type { Business, BusinessSettings } from "@/types/database";

export function SettingsClient({
  business,
  settings,
}: {
  business: Business;
  settings: BusinessSettings;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [saving, setSaving] = React.useState(false);

  const [name, setName] = React.useState(business.name);
  const [gstin, setGstin] = React.useState(business.gstin ?? "");
  const [phone, setPhone] = React.useState(business.phone ?? "");
  const [address, setAddress] = React.useState(business.address ?? "");
  const [city, setCity] = React.useState(business.city ?? "");
  const [state, setState] = React.useState(business.state ?? "");

  const [gstEnabled, setGstEnabled] = React.useState(settings.gst_enabled);
  const [gstMode, setGstMode] = React.useState<"inclusive" | "exclusive">(
    settings.gst_pricing_mode
  );
  const [defaultGstRate, setDefaultGstRate] = React.useState(String(settings.default_gst_rate));
  const [invoicePrefix, setInvoicePrefix] = React.useState(settings.invoice_prefix);
  const [allowNegativeInventory, setAllowNegativeInventory] = React.useState(
    settings.allow_negative_inventory
  );
  const [costingMethod, setCostingMethod] = React.useState<"weighted_average" | "last_purchase">(
    settings.costing_method
  );
  const [paperSize, setPaperSize] = React.useState<"A4" | "thermal_80mm" | "thermal_58mm">(
    settings.receipt_paper_size
  );
  const [invoiceTerms, setInvoiceTerms] = React.useState(settings.invoice_terms ?? "");

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: bErr } = await supabase
        .from("businesses")
        .update({
          name: name.trim(),
          gstin: gstin.trim().toUpperCase() || null,
          phone: phone.trim() || null,
          address: address.trim() || null,
          city: city.trim() || null,
          state: state.trim() || null,
        })
        .eq("id", business.id);
      if (bErr) throw bErr;

      const { error: sErr } = await supabase
        .from("business_settings")
        .update({
          gst_enabled: gstEnabled,
          gst_pricing_mode: gstMode,
          default_gst_rate: Number(defaultGstRate) || 0,
          invoice_prefix: invoicePrefix.trim() || "INV",
          allow_negative_inventory: allowNegativeInventory,
          costing_method: costingMethod,
          receipt_paper_size: paperSize,
          invoice_terms: invoiceTerms.trim() || null,
        })
        .eq("business_id", business.id);
      if (sErr) throw sErr;

      toast("Settings saved!");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save settings", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Settings</h1>
        <p className="text-sm text-slate-500">
          Configure your shop profile, GST, invoice numbering, inventory rules, and data migration
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Shop Profile</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label required>Shop Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div>
              <Label>GSTIN</Label>
              <Input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} />
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div>
              <Label>Address</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div>
              <Label>City</Label>
              <Input value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div>
              <Label>State</Label>
              <Input value={state} onChange={(e) => setState(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>GST, Billing &amp; Inventory Rules</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <label className="flex items-center gap-2.5 rounded-lg border border-slate-200 p-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={gstEnabled}
                onChange={(e) => setGstEnabled(e.target.checked)}
                className="h-4 w-4"
              />
              <span>Enable GST on Sales &amp; Purchases</span>
            </label>
            <label className="flex items-center gap-2.5 rounded-lg border border-slate-200 p-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={allowNegativeInventory}
                onChange={(e) => setAllowNegativeInventory(e.target.checked)}
                className="h-4 w-4"
              />
              <span>Allow Negative Inventory (sell when 0 stock)</span>
            </label>
            <div>
              <Label>GST Pricing Mode</Label>
              <Select
                value={gstMode}
                onChange={(e) => setGstMode(e.target.value as "inclusive" | "exclusive")}
              >
                <option value="exclusive">GST Exclusive (added on top)</option>
                <option value="inclusive">GST Inclusive (included in MRP/price)</option>
              </Select>
            </div>
            <div>
              <Label>Default GST Rate (%)</Label>
              <Input
                type="number"
                step="0.01"
                value={defaultGstRate}
                onChange={(e) => setDefaultGstRate(e.target.value)}
              />
            </div>
            <div>
              <Label>Invoice Prefix</Label>
              <Input value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} />
            </div>
            <div>
              <Label>Inventory Costing Method</Label>
              <Select
                value={costingMethod}
                onChange={(e) =>
                  setCostingMethod(e.target.value as "weighted_average" | "last_purchase")
                }
              >
                <option value="weighted_average">Weighted Average Cost</option>
                <option value="last_purchase">Last Purchase Price</option>
              </Select>
            </div>
            <div>
              <Label>Print Paper Size</Label>
              <Select
                value={paperSize}
                onChange={(e) =>
                  setPaperSize(e.target.value as "A4" | "thermal_80mm" | "thermal_58mm")
                }
              >
                <option value="A4">A4 Standard</option>
                <option value="thermal_80mm">Thermal 80mm</option>
                <option value="thermal_58mm">Thermal 58mm</option>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label>Invoice Terms &amp; Conditions</Label>
              <Textarea value={invoiceTerms} onChange={(e) => setInvoiceTerms(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Settings"}
          </Button>
        </div>
      </form>

      <DataImportWizard businessId={business.id} />
    </div>
  );
}
