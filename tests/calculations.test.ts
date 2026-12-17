import { describe, it, expect } from "vitest";
import {
  calculateLineItem,
  calculateInvoiceTotals,
  calculateWeightedAverageCost,
  calculateGrossProfit,
  distributeDiscountProportionally,
} from "../lib/calculations/invoice";
import {
  formatINR,
  getIndianFinancialYear,
  buildWhatsAppShareUrl,
} from "../lib/utilities/format";
import {
  LABEL_PRESETS,
  getCode128Bars,
  generateTspl2UpCommands,
  encodeCostPrice,
  shortenLabelName,
  shortenShopName,
} from "../lib/utilities/barcode";

describe("Invoice & GST Calculations (Paise-safe)", () => {
  it("calculates GST-exclusive line item accurately", () => {
    const res = calculateLineItem({
      quantity: 2,
      unitPrice: 799,
      discountAmount: 98,
      gstRate: 5,
      gstEnabled: true,
      gstMode: "exclusive",
    });
    expect(res.grossAmount).toBe(1598);
    expect(res.discountAmount).toBe(98);
    expect(res.taxableAmount).toBe(1500);
    expect(res.gstAmount).toBe(75);
    expect(res.lineTotal).toBe(1575);
  });

  it("calculates GST-inclusive line item accurately", () => {
    const res = calculateLineItem({
      quantity: 1,
      unitPrice: 1050,
      discountAmount: 0,
      gstRate: 5,
      gstEnabled: true,
      gstMode: "inclusive",
    });
    expect(res.taxableAmount).toBe(1000);
    expect(res.gstAmount).toBe(50);
    expect(res.lineTotal).toBe(1050);
  });

  it("skips GST when gstEnabled is false", () => {
    const res = calculateLineItem({
      quantity: 3,
      unitPrice: 500,
      gstRate: 12,
      gstEnabled: false,
    });
    expect(res.gstAmount).toBe(0);
    expect(res.lineTotal).toBe(1500);
  });

  it("calculates invoice totals and partial payment status", () => {
    const item1 = calculateLineItem({ quantity: 2, unitPrice: 1000, gstRate: 5, gstEnabled: true });
    const item2 = calculateLineItem({ quantity: 1, unitPrice: 500, gstRate: 5, gstEnabled: true });

    const totals = calculateInvoiceTotals({
      items: [item1, item2],
      billDiscount: 125,
      paidAmount: 1000,
    });

    expect(totals.subtotal).toBe(2500);
    expect(totals.gstTotal).toBe(125);
    expect(totals.totalAmount).toBe(2500);
    expect(totals.paidAmount).toBe(1000);
    expect(totals.balanceAmount).toBe(1500);
    expect(totals.paymentStatus).toBe("partially_paid");
  });

  it("marks invoice as paid when paidAmount covers total", () => {
    const item = calculateLineItem({ quantity: 1, unitPrice: 1000, gstEnabled: false });
    const totals = calculateInvoiceTotals({ items: [item], paidAmount: 1200 });
    expect(totals.paidAmount).toBe(1000);
    expect(totals.balanceAmount).toBe(0);
    expect(totals.paymentStatus).toBe("paid");
  });
});

describe("Inventory Costing & COGS Profit", () => {
  it("computes weighted average cost on new purchase", () => {
    const avg = calculateWeightedAverageCost(10, 400, 10, 500);
    expect(avg).toBe(450);
  });

  it("computes gross profit using actual COGS", () => {
    const pnl = calculateGrossProfit([
      { quantity: 4, unitPrice: 800, costPrice: 500, discountAmount: 200 },
      { quantity: 2, unitPrice: 1000, costPrice: 600 },
    ]);
    // Revenue: (3200 - 200) + 2000 = 5000
    // COGS: (4 * 500) + (2 * 600) = 3200
    expect(pnl.revenue).toBe(5000);
    expect(pnl.cogs).toBe(3200);
    expect(pnl.grossProfit).toBe(1800);
    expect(pnl.marginPercent).toBe(36);
  });
});

describe("Indian Business Formatting", () => {
  it("formats INR with Indian lakhs/crores grouping", () => {
    expect(formatINR(125000, false)).toBe("₹1,25,000");
    expect(formatINR(125000.5, true)).toBe("₹1,25,000.50");
  });

  it("computes April–March Indian Financial Year", () => {
    const fyFeb = getIndianFinancialYear(new Date("2026-02-15"));
    expect(fyFeb.from).toBe("2025-04-01");
    expect(fyFeb.to).toBe("2026-03-31");
    expect(fyFeb.label).toBe("FY 2025-26");

    const fyMay = getIndianFinancialYear(new Date("2026-05-10"));
    expect(fyMay.from).toBe("2026-04-01");
    expect(fyMay.to).toBe("2027-03-31");
    expect(fyMay.label).toBe("FY 2026-27");
  });

  it("builds WhatsApp share URL with 91 country code for 10-digit Indian mobile", () => {
    const url = buildWhatsAppShareUrl({
      phone: "9876543210",
      businessName: "Shree Garments",
      invoiceNumber: "INV-00001",
      customerName: "Amit",
      totalAmount: 1500,
      balanceAmount: 500,
    });
    expect(url.startsWith("https://wa.me/919876543210?text=")).toBe(true);
  });
});

describe("Barcode & TSC TE244 2-UP Label Generation", () => {
  it("generates Code 128B bars for SKU/barcode", () => {
    const { bars, totalWidth } = getCode128Bars("GM-1001");
    expect(bars.length).toBeGreaterThan(10);
    expect(totalWidth).toBeGreaterThan(50);
  });

  it("generates TSPL2 2-UP commands for Chromo 36x25mm (203 DPI)", () => {
    const tspl = generateTspl2UpCommands(
      [
        {
          barcodeValue: "GM-101",
          sku: "GM-101",
          productName: "Cotton Shirt",
          size: "M",
          colour: "White",
          price: 799,
          mrp: 999,
          shopName: "Shree Garments",
        },
        {
          barcodeValue: "GM-102",
          sku: "GM-102",
          productName: "Cotton Shirt",
          size: "L",
          colour: "Blue",
          price: 799,
          mrp: 999,
          shopName: "Shree Garments",
        },
      ],
      LABEL_PRESETS["36x25_2up"]
    );
    expect(tspl).toContain("SIZE 75 mm, 25 mm");
    expect(tspl).toContain('BARCODE 14,30,"128"');
    expect(tspl).toContain('BARCODE 326,30,"128"');
    expect(tspl).toContain("PRINT 1,1");
  });

  it("encodes cost price 100 as 0110010", () => {
    expect(encodeCostPrice(100)).toBe("0110010");
  });

  it("shortens long garment names for 36mm/38mm thermal labels", () => {
    const short = shortenLabelName("T SHIRT COLLAR COTTON HALF PRINT");
    expect(short).toBe("TSHIRT COL CTN HF");
    expect(short.length).toBeLessThanOrEqual(17);
  });

  it("shortens Sanjay Department Store to SANJAY DS", () => {
    expect(shortenShopName("Sanjay Department Store")).toBe("SANJAY DS");
  });

  it("distributes negotiated final amount proportionally across items", () => {
    const dist = distributeDiscountProportionally(
      [
        { quantity: 1, unitPrice: 200 },
        { quantity: 1, unitPrice: 600 },
      ],
      500
    );
    expect(dist[0].finalLineTotal).toBe(125);
    expect(dist[0].discountAmount).toBe(75);
    expect(dist[1].finalLineTotal).toBe(375);
    expect(dist[1].discountAmount).toBe(225);
  });
});
