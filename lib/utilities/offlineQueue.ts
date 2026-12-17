"use client";

import type { ProductVariant } from "@/types/database";

export interface OfflineSalePayload {
  localId: string;
  businessId: string;
  saleDate: string;
  paidAmount: number;
  paymentMethod: "cash" | "upi";
  createdAt: string;
  items: Array<{
    variant_id: string;
    product_name: string;
    article_number: string | null;
    category_name: string | null;
    size: string | null;
    colour: string | null;
    hsn_code: null;
    quantity: number;
    unit_price: number;
    discount_amount: number;
    gst_rate: number;
    gst_amount: number;
    line_total: number;
  }>;
}

const BILLS_KEY_PREFIX = "gm_offline_bills_";
const VARIANTS_KEY_PREFIX = "gm_offline_variants_";

export function getOfflineBills(businessId: string): OfflineSalePayload[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`${BILLS_KEY_PREFIX}${businessId}`);
    return raw ? (JSON.parse(raw) as OfflineSalePayload[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineBill(businessId: string, bill: OfflineSalePayload): OfflineSalePayload[] {
  const existing = getOfflineBills(businessId);
  const next = [bill, ...existing];
  window.localStorage.setItem(`${BILLS_KEY_PREFIX}${businessId}`, JSON.stringify(next));
  window.dispatchEvent(new Event("gm-offline-queue-updated"));
  return next;
}

export function removeOfflineBill(businessId: string, localId: string): OfflineSalePayload[] {
  const next = getOfflineBills(businessId).filter((b) => b.localId !== localId);
  window.localStorage.setItem(`${BILLS_KEY_PREFIX}${businessId}`, JSON.stringify(next));
  window.dispatchEvent(new Event("gm-offline-queue-updated"));
  return next;
}

export function cacheVariantsOffline(businessId: string, variants: ProductVariant[]) {
  if (typeof window === "undefined" || variants.length === 0) return;
  try {
    window.localStorage.setItem(`${VARIANTS_KEY_PREFIX}${businessId}`, JSON.stringify(variants));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedVariantsOffline(businessId: string): ProductVariant[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`${VARIANTS_KEY_PREFIX}${businessId}`);
    return raw ? (JSON.parse(raw) as ProductVariant[]) : [];
  } catch {
    return [];
  }
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("fetch")
  );
}
