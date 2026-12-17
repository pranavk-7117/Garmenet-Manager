import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrWholeFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const indianNumberFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 2,
});

/**
 * Formats a number in Indian Rupee format (e.g. ₹1,25,000.00 or ₹1,25,000).
 */
export function formatINR(amount: number | string | null | undefined, showDecimals = true): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return showDecimals ? "₹0.00" : "₹0";
  return showDecimals ? inrFormatter.format(num) : inrWholeFormatter.format(num);
}

export function formatIndianNumber(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "0";
  return indianNumberFormatter.format(num);
}

/**
 * Formats an ISO date or Date object as DD/MM/YYYY in Asia/Kolkata timezone.
 */
export function formatDateIN(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "-";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(d);
}

/**
 * Returns today's date in YYYY-MM-DD in Asia/Kolkata timezone.
 */
export function getTodayISO(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Kolkata",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export interface DateRange {
  from: string;
  to: string;
  label: string;
}

/**
 * Returns Indian Financial Year (April 1 to March 31) start/end ISO dates.
 */
export function getIndianFinancialYear(referenceDate = new Date()): DateRange {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth() + 1; // 1-12
  const startYear = month >= 4 ? year : year - 1;
  return {
    from: `${startYear}-04-01`,
    to: `${startYear + 1}-03-31`,
    label: `FY ${startYear}-${String(startYear + 1).slice(-2)}`,
  };
}

export type DashboardPeriod =
  | "today"
  | "yesterday"
  | "this_week"
  | "this_month"
  | "this_fy"
  | "custom";

export function getPeriodDateRange(period: DashboardPeriod, customFrom?: string, customTo?: string): DateRange {
  const todayStr = getTodayISO();
  const today = new Date(`${todayStr}T00:00:00`);

  switch (period) {
    case "today":
      return { from: todayStr, to: todayStr, label: "Today" };
    case "yesterday": {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      const yStr = y.toISOString().slice(0, 10);
      return { from: yStr, to: yStr, label: "Yesterday" };
    }
    case "this_week": {
      const start = new Date(today);
      const day = start.getDay();
      const diff = day === 0 ? 6 : day - 1; // Monday start
      start.setDate(start.getDate() - diff);
      return { from: start.toISOString().slice(0, 10), to: todayStr, label: "This Week" };
    }
    case "this_month": {
      const start = `${todayStr.slice(0, 7)}-01`;
      return { from: start, to: todayStr, label: "This Month" };
    }
    case "this_fy":
      return getIndianFinancialYear(today);
    case "custom":
      return {
        from: customFrom || todayStr,
        to: customTo || todayStr,
        label: "Custom Range",
      };
  }
}

export function buildWhatsAppShareUrl(params: {
  phone?: string | null;
  businessName: string;
  invoiceNumber: string;
  customerName: string;
  totalAmount: number;
  balanceAmount: number;
}): string {
  const cleanPhone = (params.phone ?? "").replace(/\D/g, "");
  const formattedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
  const lines = [
    `*${params.businessName}*`,
    `Invoice: ${params.invoiceNumber}`,
    `Customer: ${params.customerName}`,
    `Total: ${formatINR(params.totalAmount)}`,
    params.balanceAmount > 0
      ? `Balance Due: ${formatINR(params.balanceAmount)}`
      : `Status: Paid in Full`,
    `Thank you for your business!`,
  ];
  const text = encodeURIComponent(lines.join("\n"));
  return formattedPhone
    ? `https://wa.me/${formattedPhone}?text=${text}`
    : `https://wa.me/?text=${text}`;
}
