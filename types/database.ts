export type UserRole = "owner" | "employee" | "accountant";
export type PaymentMethod = "cash" | "upi" | "bank_transfer" | "card" | "credit" | "mixed";
export type PaymentStatus = "paid" | "partially_paid" | "unpaid" | "overdue" | "cancelled";

export interface Business {
  id: string;
  name: string;
  legal_name: string | null;
  gstin: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  logo_url: string | null;
  created_at: string;
}

export interface BusinessSettings {
  business_id: string;
  currency_symbol: string;
  timezone: string;
  date_format: string;
  financial_year_start_month: number;
  gst_enabled: boolean;
  default_gst_rate: number;
  gst_pricing_mode: "inclusive" | "exclusive";
  invoice_prefix: string;
  next_invoice_number: number;
  purchase_prefix: string;
  next_purchase_number: number;
  payment_prefix: string;
  next_payment_number: number;
  allow_negative_inventory: boolean;
  costing_method: "weighted_average" | "last_purchase";
  receipt_paper_size: "A4" | "thermal_80mm" | "thermal_58mm";
  invoice_terms: string | null;
  dark_mode_default: boolean;
  language: "en" | "hi" | "mr";
}

export interface Customer {
  id: string;
  business_id: string;
  name: string;
  mobile: string | null;
  address: string | null;
  gstin: string | null;
  opening_balance: number;
  credit_limit: number;
  is_walk_in: boolean;
  notes: string | null;
  is_archived: boolean;
  created_at: string;
}

export interface Supplier {
  id: string;
  business_id: string;
  name: string;
  contact_person: string | null;
  mobile: string | null;
  address: string | null;
  gstin: string | null;
  opening_balance: number;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  notes: string | null;
  is_archived: boolean;
  created_at: string;
}

export interface Category {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  hsn_code: string | null;
  default_gst_rate: number | null;
}

export interface Product {
  id: string;
  business_id: string;
  name: string;
  article_number: string | null;
  category_id: string | null;
  brand: string | null;
  supplier_id: string | null;
  hsn_code: string | null;
  gst_rate: number;
  image_url: string | null;
  description: string | null;
  is_archived: boolean;
  created_at: string;
  categories?: { name: string } | null;
  suppliers?: { name: string } | null;
  product_variants?: ProductVariant[];
}

export interface ProductVariant {
  id: string;
  business_id: string;
  product_id: string;
  sku: string;
  barcode: string | null;
  size: string;
  colour: string;
  purchase_price: number;
  avg_cost_price: number;
  selling_price: number;
  mrp: number;
  available_qty: number;
  min_stock_level: number;
  is_archived: boolean;
  products?: {
    id: string;
    name: string;
    article_number: string | null;
    category_id?: string | null;
    hsn_code: string | null;
    gst_rate: number;
    categories?: { name: string } | null;
  } | null;
}

export interface Sale {
  id: string;
  business_id: string;
  invoice_number: string;
  sale_date: string;
  sale_type: "retail" | "wholesale";
  customer_id: string | null;
  customer_name: string;
  customer_mobile: string | null;
  subtotal: number;
  discount_amount: number;
  gst_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  due_date: string | null;
  remarks: string | null;
  status: "active" | "cancelled";
  created_at: string;
}

export interface Purchase {
  id: string;
  business_id: string;
  purchase_number: string;
  supplier_invoice_number: string | null;
  purchase_date: string;
  supplier_id: string | null;
  supplier_name: string;
  subtotal: number;
  discount_amount: number;
  gst_amount: number;
  transport_charges: number;
  other_charges: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  due_date: string | null;
  remarks: string | null;
  status: "active" | "cancelled";
  created_at: string;
}

export interface Payment {
  id: string;
  business_id: string;
  payment_number: string;
  payment_date: string;
  direction: "in" | "out";
  party_type: "customer" | "supplier";
  customer_id: string | null;
  supplier_id: string | null;
  amount: number;
  unallocated_amount: number;
  payment_method: Exclude<PaymentMethod, "credit">;
  reference_number: string | null;
  notes: string | null;
  created_at: string;
  customers?: { name: string; mobile: string | null } | null;
  suppliers?: { name: string; mobile: string | null } | null;
}

export interface Expense {
  id: string;
  business_id: string;
  expense_date: string;
  category_id: string | null;
  category_name: string;
  amount: number;
  payment_method: "cash" | "upi" | "bank_transfer" | "card";
  description: string | null;
  receipt_url: string | null;
  created_at: string;
}
