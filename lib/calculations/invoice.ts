/**
 * Precise integer-paise financial calculation helpers.
 * Avoids floating-point rounding drift in monetary calculations.
 */

export function toPaise(amount: number): number {
  return Math.round((Number.isFinite(amount) ? amount : 0) * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function roundMoney(amount: number): number {
  return fromPaise(toPaise(amount));
}

export type GstPricingMode = "exclusive" | "inclusive";

export interface LineItemInput {
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  gstRate?: number;
  gstEnabled?: boolean;
  gstMode?: GstPricingMode;
}

export interface LineItemCalculated {
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  gstAmount: number;
  lineTotal: number;
}

export function calculateLineItem(input: LineItemInput): LineItemCalculated {
  const qty = Math.max(0, Math.floor(input.quantity || 0));
  const unitPaise = toPaise(Math.max(0, input.unitPrice || 0));
  const grossPaise = qty * unitPaise;
  const discountPaise = Math.min(grossPaise, toPaise(Math.max(0, input.discountAmount || 0)));
  const netAfterDiscountPaise = grossPaise - discountPaise;

  const gstEnabled = input.gstEnabled ?? true;
  const gstRate = gstEnabled ? Math.max(0, input.gstRate ?? 0) : 0;
  const mode = input.gstMode ?? "exclusive";

  let taxablePaise = netAfterDiscountPaise;
  let gstPaise = 0;
  let totalPaise = netAfterDiscountPaise;

  if (gstRate > 0) {
    if (mode === "exclusive") {
      gstPaise = Math.round((netAfterDiscountPaise * gstRate) / 100);
      totalPaise = netAfterDiscountPaise + gstPaise;
    } else {
      // Inclusive: netAfterDiscountPaise already includes GST
      taxablePaise = Math.round((netAfterDiscountPaise * 100) / (100 + gstRate));
      gstPaise = netAfterDiscountPaise - taxablePaise;
      totalPaise = netAfterDiscountPaise;
    }
  }

  return {
    grossAmount: fromPaise(grossPaise),
    discountAmount: fromPaise(discountPaise),
    taxableAmount: fromPaise(taxablePaise),
    gstAmount: fromPaise(gstPaise),
    lineTotal: fromPaise(totalPaise),
  };
}

export interface InvoiceTotalsInput {
  items: LineItemCalculated[];
  billDiscount?: number;
  transportCharges?: number;
  otherCharges?: number;
  paidAmount?: number;
}

export interface InvoiceTotalsResult {
  subtotal: number;
  gstTotal: number;
  billDiscount: number;
  extraCharges: number;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  paymentStatus: "paid" | "partially_paid" | "unpaid";
}

export function calculateInvoiceTotals(input: InvoiceTotalsInput): InvoiceTotalsResult {
  const subtotalPaise = input.items.reduce((sum, i) => sum + toPaise(i.taxableAmount), 0);
  const gstPaise = input.items.reduce((sum, i) => sum + toPaise(i.gstAmount), 0);
  const billDiscountPaise = toPaise(Math.max(0, input.billDiscount ?? 0));
  const extraPaise =
    toPaise(Math.max(0, input.transportCharges ?? 0)) +
    toPaise(Math.max(0, input.otherCharges ?? 0));

  const totalPaise = Math.max(0, subtotalPaise + gstPaise - billDiscountPaise + extraPaise);
  const paidPaise = Math.min(totalPaise, toPaise(Math.max(0, input.paidAmount ?? 0)));
  const balancePaise = Math.max(0, totalPaise - paidPaise);

  let paymentStatus: "paid" | "partially_paid" | "unpaid" = "unpaid";
  if (totalPaise === 0 || balancePaise === 0) {
    paymentStatus = "paid";
  } else if (paidPaise > 0) {
    paymentStatus = "partially_paid";
  }

  return {
    subtotal: fromPaise(subtotalPaise),
    gstTotal: fromPaise(gstPaise),
    billDiscount: fromPaise(billDiscountPaise),
    extraCharges: fromPaise(extraPaise),
    totalAmount: fromPaise(totalPaise),
    paidAmount: fromPaise(paidPaise),
    balanceAmount: fromPaise(balancePaise),
    paymentStatus,
  };
}

/**
 * Weighted average unit cost after a new purchase.
 */
export function calculateWeightedAverageCost(
  existingQty: number,
  existingAvgCost: number,
  addedQty: number,
  addedUnitCost: number
): number {
  const safeExistingQty = Math.max(0, existingQty);
  const safeAddedQty = Math.max(0, addedQty);
  const newTotalQty = safeExistingQty + safeAddedQty;
  if (newTotalQty <= 0) return roundMoney(addedUnitCost);

  const totalValuePaise =
    safeExistingQty * toPaise(existingAvgCost) + safeAddedQty * toPaise(addedUnitCost);
  return fromPaise(Math.round(totalValuePaise / newTotalQty));
}

/**
 * Gross profit using actual Cost of Goods Sold (COGS) from sold items.
 */
export function calculateGrossProfit(
  saleItems: Array<{ quantity: number; unitPrice: number; costPrice: number; discountAmount?: number }>
): { revenue: number; cogs: number; grossProfit: number; marginPercent: number } {
  let revenuePaise = 0;
  let cogsPaise = 0;

  for (const item of saleItems) {
    const lineRev = item.quantity * toPaise(item.unitPrice) - toPaise(item.discountAmount ?? 0);
    const lineCogs = item.quantity * toPaise(item.costPrice);
    revenuePaise += lineRev;
    cogsPaise += lineCogs;
  }

  const profitPaise = revenuePaise - cogsPaise;
  const marginPercent =
    revenuePaise > 0 ? Math.round((profitPaise / revenuePaise) * 10000) / 100 : 0;

  return {
    revenue: fromPaise(revenuePaise),
    cogs: fromPaise(cogsPaise),
    grossProfit: fromPaise(profitPaise),
    marginPercent,
  };
}

/**
 * Proportionally distributes a negotiated final bill amount across line items.
 * Example: Nightpant ₹200 + Shirt ₹600 = ₹800 -> Final ₹500 => Nightpant ₹125, Shirt ₹375.
 */
export function distributeDiscountProportionally(
  items: Array<{ quantity: number; unitPrice: number }>,
  finalTotalAmount: number
): Array<{
  printedLineTotal: number;
  finalLineTotal: number;
  discountAmount: number;
  effectiveUnitPrice: number;
}> {
  const printedPaiseList = items.map(
    (item) => Math.max(0, Math.floor(item.quantity)) * toPaise(Math.max(0, item.unitPrice))
  );
  const totalPrintedPaise = printedPaiseList.reduce((s, p) => s + p, 0);
  const targetPaise = Math.max(0, toPaise(finalTotalAmount));

  if (totalPrintedPaise === 0 || items.length === 0) {
    return items.map(() => ({
      printedLineTotal: 0,
      finalLineTotal: 0,
      discountAmount: 0,
      effectiveUnitPrice: 0,
    }));
  }

  let allocatedPaise = 0;
  return items.map((item, idx) => {
    const printedPaise = printedPaiseList[idx];
    const isLast = idx === items.length - 1;
    const finalLinePaise = isLast
      ? Math.max(0, targetPaise - allocatedPaise)
      : Math.round((printedPaise * targetPaise) / totalPrintedPaise);

    allocatedPaise += finalLinePaise;
    const discountPaise = Math.max(0, printedPaise - finalLinePaise);
    const qty = Math.max(1, Math.floor(item.quantity));

    return {
      printedLineTotal: fromPaise(printedPaise),
      finalLineTotal: fromPaise(finalLinePaise),
      discountAmount: fromPaise(discountPaise),
      effectiveUnitPrice: fromPaise(Math.round(finalLinePaise / qty)),
    };
  });
}
