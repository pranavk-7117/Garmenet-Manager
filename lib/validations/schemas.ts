import { z } from "zod";

export const onboardingSchema = z.object({
  businessName: z.string().trim().min(2, "Shop name must be at least 2 characters"),
  gstin: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(v), {
      message: "Invalid 15-character GSTIN format",
    }),
  phone: z.string().trim().optional(),
  address: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  gstEnabled: z.boolean().default(true),
});

export const customerSchema = z.object({
  name: z.string().trim().min(1, "Customer name is required"),
  mobile: z.string().trim().optional(),
  address: z.string().trim().optional(),
  gstin: z.string().trim().optional(),
  opening_balance: z.coerce.number().min(0).default(0),
  credit_limit: z.coerce.number().min(0).default(0),
  notes: z.string().trim().optional(),
});

export const supplierSchema = z.object({
  name: z.string().trim().min(1, "Supplier name is required"),
  contact_person: z.string().trim().optional(),
  mobile: z.string().trim().optional(),
  address: z.string().trim().optional(),
  gstin: z.string().trim().optional(),
  opening_balance: z.coerce.number().min(0).default(0),
  bank_name: z.string().trim().optional(),
  bank_account_number: z.string().trim().optional(),
  bank_ifsc: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const productSchema = z.object({
  name: z.string().trim().min(1, "Product name is required"),
  article_number: z.string().trim().optional(),
  category_id: z.string().optional(),
  brand: z.string().trim().optional(),
  supplier_id: z.string().optional(),
  hsn_code: z.string().trim().optional(),
  gst_rate: z.coerce.number().min(0).max(28).default(5),
  description: z.string().trim().optional(),
  sku: z.string().trim().min(1, "SKU is required"),
  barcode: z.string().trim().optional(),
  size: z.string().trim().min(1, "Size is required"),
  colour: z.string().trim().min(1, "Colour is required"),
  purchase_price: z.coerce.number().min(0),
  selling_price: z.coerce.number().min(0),
  mrp: z.coerce.number().min(0),
  available_qty: z.coerce.number().int().default(0),
  min_stock_level: z.coerce.number().int().min(0).default(5),
});

export const expenseSchema = z.object({
  expense_date: z.string().min(1, "Date is required"),
  category_name: z.string().trim().min(1, "Category is required"),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  payment_method: z.enum(["cash", "upi", "bank_transfer", "card"]),
  description: z.string().trim().optional(),
});

export const paymentSchema = z.object({
  payment_date: z.string().min(1, "Date is required"),
  direction: z.enum(["in", "out"]),
  party_type: z.enum(["customer", "supplier"]),
  party_id: z.string().min(1, "Please select a party"),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  payment_method: z.enum(["cash", "upi", "bank_transfer", "card", "mixed"]),
  reference_number: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const saleItemSchema = z.object({
  variant_id: z.string().optional().nullable(),
  product_name: z.string().min(1, "Product name is required"),
  article_number: z.string().optional().nullable(),
  category_name: z.string().optional().nullable(),
  size: z.string().optional().nullable(),
  colour: z.string().optional().nullable(),
  hsn_code: z.string().optional().nullable(),
  quantity: z.coerce.number().int().positive("Quantity must be at least 1"),
  unit_price: z.coerce.number().min(0),
  discount_amount: z.coerce.number().min(0).default(0),
  gst_rate: z.coerce.number().min(0).default(0),
  gst_amount: z.coerce.number().min(0).default(0),
  line_total: z.coerce.number().min(0),
});

export const createSaleSchema = z.object({
  sale_date: z.string().min(1),
  sale_type: z.enum(["retail", "wholesale"]).default("retail"),
  customer_id: z.string().optional().nullable(),
  customer_name: z.string().trim().min(1, "Customer name is required"),
  customer_mobile: z.string().trim().optional().nullable(),
  discount_amount: z.coerce.number().min(0).default(0),
  paid_amount: z.coerce.number().min(0).default(0),
  payment_method: z.enum(["cash", "upi", "bank_transfer", "card", "credit", "mixed"]),
  due_date: z.string().optional().nullable(),
  remarks: z.string().trim().optional().nullable(),
  items: z.array(saleItemSchema).min(1, "Add at least one item"),
});
