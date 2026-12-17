-- Garment Manager: Atomic Transactional RPCs
-- Ensures inventory, invoices, payments, and ledgers stay 100% consistent.

-- ============================================================================
-- 1. CREATE SALE ATOMICALLY
-- ============================================================================
CREATE OR REPLACE FUNCTION public.create_sale_tx(
  p_business_id UUID,
  p_sale_date DATE,
  p_sale_type TEXT,
  p_customer_id UUID,
  p_customer_name TEXT,
  p_customer_mobile TEXT,
  p_discount_amount NUMERIC(14,2),
  p_paid_amount NUMERIC(14,2),
  p_payment_method TEXT,
  p_due_date DATE,
  p_remarks TEXT,
  p_items JSONB -- array of {variant_id, product_name, article_number, category_name, size, colour, hsn_code, quantity, unit_price, discount_amount, gst_rate, gst_amount, line_total}
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_settings public.business_settings%ROWTYPE;
  v_invoice_number TEXT;
  v_sale_id UUID;
  v_subtotal NUMERIC(14,2) := 0;
  v_total_gst NUMERIC(14,2) := 0;
  v_total_amount NUMERIC(14,2) := 0;
  v_balance_amount NUMERIC(14,2) := 0;
  v_payment_status TEXT;
  v_item JSONB;
  v_variant public.product_variants%ROWTYPE;
  v_new_qty INTEGER;
  v_payment_id UUID;
  v_payment_number TEXT;
  v_cost_price NUMERIC(14,2);
BEGIN
  IF NOT public.is_business_member(p_business_id) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_settings
  FROM public.business_settings
  WHERE business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business settings not found';
  END IF;

  IF jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Sale must contain at least one item';
  END IF;

  -- Generate sequential invoice number
  v_invoice_number := v_settings.invoice_prefix || '-' || LPAD(v_settings.next_invoice_number::TEXT, 5, '0');
  UPDATE public.business_settings
  SET next_invoice_number = next_invoice_number + 1, updated_at = now()
  WHERE business_id = p_business_id;

  -- Compute totals from items
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_subtotal := v_subtotal + ((v_item->>'quantity')::INTEGER * (v_item->>'unit_price')::NUMERIC(14,2)) - COALESCE((v_item->>'discount_amount')::NUMERIC(14,2), 0);
    v_total_gst := v_total_gst + COALESCE((v_item->>'gst_amount')::NUMERIC(14,2), 0);
  END LOOP;

  v_total_amount := GREATEST(0, v_subtotal - COALESCE(p_discount_amount, 0) + v_total_gst);
  v_balance_amount := GREATEST(0, v_total_amount - COALESCE(p_paid_amount, 0));

  IF COALESCE(p_paid_amount, 0) >= v_total_amount THEN
    v_payment_status := 'paid';
  ELSIF COALESCE(p_paid_amount, 0) > 0 THEN
    v_payment_status := 'partially_paid';
  ELSE
    v_payment_status := 'unpaid';
  END IF;

  INSERT INTO public.sales (
    business_id, invoice_number, sale_date, sale_type, customer_id,
    customer_name, customer_mobile, subtotal, discount_amount, gst_amount,
    total_amount, paid_amount, balance_amount, payment_method, payment_status,
    due_date, remarks, created_by
  )
  VALUES (
    p_business_id, v_invoice_number, COALESCE(p_sale_date, CURRENT_DATE), COALESCE(p_sale_type, 'retail'), p_customer_id,
    p_customer_name, NULLIF(TRIM(p_customer_mobile), ''), v_subtotal, COALESCE(p_discount_amount, 0), v_total_gst,
    v_total_amount, COALESCE(p_paid_amount, 0), v_balance_amount, COALESCE(p_payment_method, 'cash'), v_payment_status,
    p_due_date, NULLIF(TRIM(p_remarks), ''), v_user_id
  )
  RETURNING id INTO v_sale_id;

  -- Insert items & deduct stock
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_cost_price := 0;
    IF (v_item->>'variant_id') IS NOT NULL AND (v_item->>'variant_id') <> '' THEN
      SELECT * INTO v_variant
      FROM public.product_variants
      WHERE id = (v_item->>'variant_id')::UUID AND business_id = p_business_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Product variant not found';
      END IF;

      v_new_qty := v_variant.available_qty - (v_item->>'quantity')::INTEGER;
      IF v_new_qty < 0 AND NOT v_settings.allow_negative_inventory THEN
        RAISE EXCEPTION 'Insufficient stock for SKU % (available: %, requested: %)', v_variant.sku, v_variant.available_qty, (v_item->>'quantity')::INTEGER;
      END IF;

      v_cost_price := CASE
        WHEN v_settings.costing_method = 'weighted_average' AND v_variant.avg_cost_price > 0 THEN v_variant.avg_cost_price
        ELSE v_variant.purchase_price
      END;

      UPDATE public.product_variants
      SET available_qty = v_new_qty, updated_at = now()
      WHERE id = v_variant.id;

      INSERT INTO public.stock_movements (
        business_id, variant_id, movement_type, quantity_change, balance_after,
        unit_cost, reference_type, reference_id, reason, created_by
      )
      VALUES (
        p_business_id, v_variant.id, 'sale', -((v_item->>'quantity')::INTEGER), v_new_qty,
        v_cost_price, 'sale', v_sale_id, 'Sale ' || v_invoice_number, v_user_id
      );
    END IF;

    INSERT INTO public.sale_items (
      business_id, sale_id, variant_id, product_name, article_number, category_name,
      size, colour, hsn_code, quantity, unit_price, cost_price, discount_amount,
      gst_rate, gst_amount, line_total
    )
    VALUES (
      p_business_id, v_sale_id,
      NULLIF(v_item->>'variant_id', '')::UUID,
      v_item->>'product_name',
      v_item->>'article_number',
      v_item->>'category_name',
      v_item->>'size',
      v_item->>'colour',
      v_item->>'hsn_code',
      (v_item->>'quantity')::INTEGER,
      (v_item->>'unit_price')::NUMERIC(14,2),
      v_cost_price,
      COALESCE((v_item->>'discount_amount')::NUMERIC(14,2), 0),
      COALESCE((v_item->>'gst_rate')::NUMERIC(5,2), 0),
      COALESCE((v_item->>'gst_amount')::NUMERIC(14,2), 0),
      (v_item->>'line_total')::NUMERIC(14,2)
    );
  END LOOP;

  -- Ledger debit for customer
  IF p_customer_id IS NOT NULL THEN
    INSERT INTO public.ledger_entries (
      business_id, party_type, customer_id, entry_date, entry_type,
      debit, credit, reference_type, reference_id, description, created_by
    )
    VALUES (
      p_business_id, 'customer', p_customer_id, COALESCE(p_sale_date, CURRENT_DATE), 'sale',
      v_total_amount, 0, 'sale', v_sale_id, 'Sale Invoice ' || v_invoice_number, v_user_id
    );
  END IF;

  -- Record initial payment if paid_amount > 0
  IF COALESCE(p_paid_amount, 0) > 0 THEN
    v_payment_number := v_settings.payment_prefix || '-' || LPAD(v_settings.next_payment_number::TEXT, 5, '0');
    UPDATE public.business_settings
    SET next_payment_number = next_payment_number + 1
    WHERE business_id = p_business_id;

    INSERT INTO public.payments (
      business_id, payment_number, payment_date, direction, party_type,
      customer_id, amount, unallocated_amount, payment_method, notes, created_by
    )
    VALUES (
      p_business_id, v_payment_number, COALESCE(p_sale_date, CURRENT_DATE), 'in', 'customer',
      p_customer_id, LEAST(p_paid_amount, v_total_amount), 0,
      CASE WHEN p_payment_method = 'credit' THEN 'cash' ELSE COALESCE(p_payment_method, 'cash') END,
      'Payment for ' || v_invoice_number, v_user_id
    )
    RETURNING id INTO v_payment_id;

    INSERT INTO public.payment_allocations (business_id, payment_id, sale_id, allocated_amount)
    VALUES (p_business_id, v_payment_id, v_sale_id, LEAST(p_paid_amount, v_total_amount));

    IF p_customer_id IS NOT NULL THEN
      INSERT INTO public.ledger_entries (
        business_id, party_type, customer_id, entry_date, entry_type,
        debit, credit, reference_type, reference_id, description, created_by
      )
      VALUES (
        p_business_id, 'customer', p_customer_id, COALESCE(p_sale_date, CURRENT_DATE), 'payment_in',
        0, LEAST(p_paid_amount, v_total_amount), 'payment', v_payment_id, 'Payment ' || v_payment_number || ' for ' || v_invoice_number, v_user_id
      );
    END IF;
  END IF;

  INSERT INTO public.audit_logs (business_id, user_id, action, entity_type, entity_id, details)
  VALUES (p_business_id, v_user_id, 'create', 'sale', v_sale_id, jsonb_build_object('invoice_number', v_invoice_number, 'total_amount', v_total_amount));

  RETURN v_sale_id;
END;
$$;

-- ============================================================================
-- 2. CANCEL SALE ATOMICALLY
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cancel_sale_tx(p_sale_id UUID, p_reason TEXT DEFAULT 'Cancelled by user')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_sale public.sales%ROWTYPE;
  v_item public.sale_items%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_new_qty INTEGER;
BEGIN
  SELECT * INTO v_sale FROM public.sales WHERE id = p_sale_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF;
  IF NOT public.has_business_role(v_sale.business_id, ARRAY['owner', 'accountant']) THEN
    RAISE EXCEPTION 'Only owners or accountants can cancel sales';
  END IF;
  IF v_sale.status = 'cancelled' THEN
    RAISE EXCEPTION 'Sale is already cancelled';
  END IF;

  UPDATE public.sales
  SET status = 'cancelled', payment_status = 'cancelled', balance_amount = 0, updated_by = v_user_id, updated_at = now()
  WHERE id = p_sale_id;

  -- Restore stock
  FOR v_item IN SELECT * FROM public.sale_items WHERE sale_id = p_sale_id
  LOOP
    IF v_item.variant_id IS NOT NULL THEN
      SELECT * INTO v_variant FROM public.product_variants WHERE id = v_item.variant_id FOR UPDATE;
      IF FOUND THEN
        v_new_qty := v_variant.available_qty + v_item.quantity;
        UPDATE public.product_variants SET available_qty = v_new_qty, updated_at = now() WHERE id = v_variant.id;
        INSERT INTO public.stock_movements (
          business_id, variant_id, movement_type, quantity_change, balance_after,
          unit_cost, reference_type, reference_id, reason, created_by
        )
        VALUES (
          v_sale.business_id, v_variant.id, 'sale_cancel', v_item.quantity, v_new_qty,
          v_item.cost_price, 'sale', p_sale_id, 'Cancelled ' || v_sale.invoice_number || ': ' || COALESCE(p_reason, ''), v_user_id
        );
      END IF;
    END IF;
  END LOOP;

  -- Reverse ledger entry
  IF v_sale.customer_id IS NOT NULL THEN
    INSERT INTO public.ledger_entries (
      business_id, party_type, customer_id, entry_date, entry_type,
      debit, credit, reference_type, reference_id, description, created_by
    )
    VALUES (
      v_sale.business_id, 'customer', v_sale.customer_id, CURRENT_DATE, 'sale_cancel',
      0, v_sale.total_amount, 'sale', p_sale_id, 'Reversal of cancelled ' || v_sale.invoice_number, v_user_id
    );
  END IF;

  INSERT INTO public.audit_logs (business_id, user_id, action, entity_type, entity_id, details)
  VALUES (v_sale.business_id, v_user_id, 'cancel', 'sale', p_sale_id, jsonb_build_object('invoice_number', v_sale.invoice_number, 'reason', p_reason));
END;
$$;

-- ============================================================================
-- 3. CREATE PURCHASE ATOMICALLY
-- ============================================================================
CREATE OR REPLACE FUNCTION public.create_purchase_tx(
  p_business_id UUID,
  p_purchase_date DATE,
  p_supplier_id UUID,
  p_supplier_name TEXT,
  p_supplier_invoice_number TEXT,
  p_discount_amount NUMERIC(14,2),
  p_transport_charges NUMERIC(14,2),
  p_other_charges NUMERIC(14,2),
  p_paid_amount NUMERIC(14,2),
  p_payment_method TEXT,
  p_due_date DATE,
  p_remarks TEXT,
  p_items JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_settings public.business_settings%ROWTYPE;
  v_purchase_number TEXT;
  v_purchase_id UUID;
  v_subtotal NUMERIC(14,2) := 0;
  v_total_gst NUMERIC(14,2) := 0;
  v_total_amount NUMERIC(14,2) := 0;
  v_balance_amount NUMERIC(14,2) := 0;
  v_payment_status TEXT;
  v_item JSONB;
  v_variant public.product_variants%ROWTYPE;
  v_new_qty INTEGER;
  v_new_avg_cost NUMERIC(14,2);
  v_payment_id UUID;
  v_payment_number TEXT;
BEGIN
  IF NOT public.is_business_member(p_business_id) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_settings FROM public.business_settings WHERE business_id = p_business_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Business settings not found'; END IF;
  IF jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Purchase must contain at least one item'; END IF;

  v_purchase_number := v_settings.purchase_prefix || '-' || LPAD(v_settings.next_purchase_number::TEXT, 5, '0');
  UPDATE public.business_settings SET next_purchase_number = next_purchase_number + 1, updated_at = now() WHERE business_id = p_business_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_subtotal := v_subtotal + ((v_item->>'quantity')::INTEGER * (v_item->>'purchase_rate')::NUMERIC(14,2)) - COALESCE((v_item->>'discount_amount')::NUMERIC(14,2), 0);
    v_total_gst := v_total_gst + COALESCE((v_item->>'gst_amount')::NUMERIC(14,2), 0);
  END LOOP;

  v_total_amount := GREATEST(0, v_subtotal - COALESCE(p_discount_amount, 0) + v_total_gst + COALESCE(p_transport_charges, 0) + COALESCE(p_other_charges, 0));
  v_balance_amount := GREATEST(0, v_total_amount - COALESCE(p_paid_amount, 0));

  IF COALESCE(p_paid_amount, 0) >= v_total_amount THEN
    v_payment_status := 'paid';
  ELSIF COALESCE(p_paid_amount, 0) > 0 THEN
    v_payment_status := 'partially_paid';
  ELSE
    v_payment_status := 'unpaid';
  END IF;

  INSERT INTO public.purchases (
    business_id, purchase_number, supplier_invoice_number, purchase_date,
    supplier_id, supplier_name, subtotal, discount_amount, gst_amount,
    transport_charges, other_charges, total_amount, paid_amount, balance_amount,
    payment_method, payment_status, due_date, remarks, created_by
  )
  VALUES (
    p_business_id, v_purchase_number, NULLIF(TRIM(p_supplier_invoice_number), ''), COALESCE(p_purchase_date, CURRENT_DATE),
    p_supplier_id, p_supplier_name, v_subtotal, COALESCE(p_discount_amount, 0), v_total_gst,
    COALESCE(p_transport_charges, 0), COALESCE(p_other_charges, 0), v_total_amount, COALESCE(p_paid_amount, 0), v_balance_amount,
    COALESCE(p_payment_method, 'cash'), v_payment_status, p_due_date, NULLIF(TRIM(p_remarks), ''), v_user_id
  )
  RETURNING id INTO v_purchase_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF (v_item->>'variant_id') IS NOT NULL AND (v_item->>'variant_id') <> '' THEN
      SELECT * INTO v_variant FROM public.product_variants WHERE id = (v_item->>'variant_id')::UUID AND business_id = p_business_id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Product variant not found'; END IF;

      v_new_qty := v_variant.available_qty + (v_item->>'quantity')::INTEGER;
      -- Weighted average cost update
      IF v_new_qty > 0 THEN
        v_new_avg_cost := ROUND(
          ((GREATEST(0, v_variant.available_qty) * COALESCE(NULLIF(v_variant.avg_cost_price, 0), v_variant.purchase_price))
          + ((v_item->>'quantity')::INTEGER * (v_item->>'purchase_rate')::NUMERIC(14,2))) / v_new_qty,
          2
        );
      ELSE
        v_new_avg_cost := (v_item->>'purchase_rate')::NUMERIC(14,2);
      END IF;

      UPDATE public.product_variants
      SET available_qty = v_new_qty,
          purchase_price = (v_item->>'purchase_rate')::NUMERIC(14,2),
          avg_cost_price = v_new_avg_cost,
          updated_at = now()
      WHERE id = v_variant.id;

      INSERT INTO public.stock_movements (
        business_id, variant_id, movement_type, quantity_change, balance_after,
        unit_cost, reference_type, reference_id, reason, created_by
      )
      VALUES (
        p_business_id, v_variant.id, 'purchase', (v_item->>'quantity')::INTEGER, v_new_qty,
        (v_item->>'purchase_rate')::NUMERIC(14,2), 'purchase', v_purchase_id, 'Purchase ' || v_purchase_number, v_user_id
      );
    END IF;

    INSERT INTO public.purchase_items (
      business_id, purchase_id, variant_id, product_name, article_number, category_name,
      size, colour, quantity, purchase_rate, discount_amount, gst_rate, gst_amount, line_total
    )
    VALUES (
      p_business_id, v_purchase_id, NULLIF(v_item->>'variant_id', '')::UUID,
      v_item->>'product_name', v_item->>'article_number', v_item->>'category_name',
      v_item->>'size', v_item->>'colour', (v_item->>'quantity')::INTEGER,
      (v_item->>'purchase_rate')::NUMERIC(14,2), COALESCE((v_item->>'discount_amount')::NUMERIC(14,2), 0),
      COALESCE((v_item->>'gst_rate')::NUMERIC(5,2), 0), COALESCE((v_item->>'gst_amount')::NUMERIC(14,2), 0),
      (v_item->>'line_total')::NUMERIC(14,2)
    );
  END LOOP;

  IF p_supplier_id IS NOT NULL THEN
    INSERT INTO public.ledger_entries (
      business_id, party_type, supplier_id, entry_date, entry_type,
      debit, credit, reference_type, reference_id, description, created_by
    )
    VALUES (
      p_business_id, 'supplier', p_supplier_id, COALESCE(p_purchase_date, CURRENT_DATE), 'purchase',
      0, v_total_amount, 'purchase', v_purchase_id, 'Purchase ' || v_purchase_number, v_user_id
    );
  END IF;

  IF COALESCE(p_paid_amount, 0) > 0 THEN
    v_payment_number := v_settings.payment_prefix || '-' || LPAD(v_settings.next_payment_number::TEXT, 5, '0');
    UPDATE public.business_settings SET next_payment_number = next_payment_number + 1 WHERE business_id = p_business_id;

    INSERT INTO public.payments (
      business_id, payment_number, payment_date, direction, party_type,
      supplier_id, amount, unallocated_amount, payment_method, notes, created_by
    )
    VALUES (
      p_business_id, v_payment_number, COALESCE(p_purchase_date, CURRENT_DATE), 'out', 'supplier',
      p_supplier_id, LEAST(p_paid_amount, v_total_amount), 0,
      CASE WHEN p_payment_method = 'credit' THEN 'cash' ELSE COALESCE(p_payment_method, 'cash') END,
      'Payment for ' || v_purchase_number, v_user_id
    )
    RETURNING id INTO v_payment_id;

    INSERT INTO public.payment_allocations (business_id, payment_id, purchase_id, allocated_amount)
    VALUES (p_business_id, v_payment_id, v_purchase_id, LEAST(p_paid_amount, v_total_amount));

    IF p_supplier_id IS NOT NULL THEN
      INSERT INTO public.ledger_entries (
        business_id, party_type, supplier_id, entry_date, entry_type,
        debit, credit, reference_type, reference_id, description, created_by
      )
      VALUES (
        p_business_id, 'supplier', p_supplier_id, COALESCE(p_purchase_date, CURRENT_DATE), 'payment_out',
        LEAST(p_paid_amount, v_total_amount), 0, 'payment', v_payment_id, 'Payment ' || v_payment_number || ' for ' || v_purchase_number, v_user_id
      );
    END IF;
  END IF;

  INSERT INTO public.audit_logs (business_id, user_id, action, entity_type, entity_id, details)
  VALUES (p_business_id, v_user_id, 'create', 'purchase', v_purchase_id, jsonb_build_object('purchase_number', v_purchase_number, 'total_amount', v_total_amount));

  RETURN v_purchase_id;
END;
$$;

-- ============================================================================
-- 4. RECORD PAYMENT & ALLOCATE TO INVOICES ATOMICALLY
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_payment_tx(
  p_business_id UUID,
  p_payment_date DATE,
  p_direction TEXT, -- 'in' or 'out'
  p_party_type TEXT, -- 'customer' or 'supplier'
  p_customer_id UUID,
  p_supplier_id UUID,
  p_amount NUMERIC(14,2),
  p_payment_method TEXT,
  p_reference_number TEXT,
  p_notes TEXT,
  p_allocations JSONB DEFAULT '[]'::JSONB -- [{invoice_id, amount}]
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_settings public.business_settings%ROWTYPE;
  v_payment_number TEXT;
  v_payment_id UUID;
  v_total_allocated NUMERIC(14,2) := 0;
  v_alloc JSONB;
  v_alloc_amt NUMERIC(14,2);
  v_sale public.sales%ROWTYPE;
  v_purchase public.purchases%ROWTYPE;
BEGIN
  IF NOT public.is_business_member(p_business_id) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF p_amount <= 0 THEN RAISE EXCEPTION 'Payment amount must be greater than zero'; END IF;

  SELECT * INTO v_settings FROM public.business_settings WHERE business_id = p_business_id FOR UPDATE;
  v_payment_number := v_settings.payment_prefix || '-' || LPAD(v_settings.next_payment_number::TEXT, 5, '0');
  UPDATE public.business_settings SET next_payment_number = next_payment_number + 1 WHERE business_id = p_business_id;

  FOR v_alloc IN SELECT * FROM jsonb_array_elements(p_allocations)
  LOOP
    v_total_allocated := v_total_allocated + (v_alloc->>'amount')::NUMERIC(14,2);
  END LOOP;

  IF v_total_allocated > p_amount THEN
    RAISE EXCEPTION 'Allocated amount (%) cannot exceed payment amount (%)', v_total_allocated, p_amount;
  END IF;

  INSERT INTO public.payments (
    business_id, payment_number, payment_date, direction, party_type,
    customer_id, supplier_id, amount, unallocated_amount, payment_method,
    reference_number, notes, created_by
  )
  VALUES (
    p_business_id, v_payment_number, COALESCE(p_payment_date, CURRENT_DATE), p_direction, p_party_type,
    p_customer_id, p_supplier_id, p_amount, p_amount - v_total_allocated, COALESCE(p_payment_method, 'cash'),
    NULLIF(TRIM(p_reference_number), ''), NULLIF(TRIM(p_notes), ''), v_user_id
  )
  RETURNING id INTO v_payment_id;

  FOR v_alloc IN SELECT * FROM jsonb_array_elements(p_allocations)
  LOOP
    v_alloc_amt := (v_alloc->>'amount')::NUMERIC(14,2);
    IF v_alloc_amt > 0 THEN
      IF p_party_type = 'customer' THEN
        SELECT * INTO v_sale FROM public.sales WHERE id = (v_alloc->>'invoice_id')::UUID AND business_id = p_business_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Sale invoice not found'; END IF;
        INSERT INTO public.payment_allocations (business_id, payment_id, sale_id, allocated_amount)
        VALUES (p_business_id, v_payment_id, v_sale.id, v_alloc_amt);

        UPDATE public.sales
        SET paid_amount = paid_amount + v_alloc_amt,
            balance_amount = GREATEST(0, total_amount - (paid_amount + v_alloc_amt)),
            payment_status = CASE
              WHEN paid_amount + v_alloc_amt >= total_amount THEN 'paid'
              WHEN paid_amount + v_alloc_amt > 0 THEN 'partially_paid'
              ELSE 'unpaid'
            END,
            updated_at = now()
        WHERE id = v_sale.id;
      ELSE
        SELECT * INTO v_purchase FROM public.purchases WHERE id = (v_alloc->>'invoice_id')::UUID AND business_id = p_business_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Purchase invoice not found'; END IF;
        INSERT INTO public.payment_allocations (business_id, payment_id, purchase_id, allocated_amount)
        VALUES (p_business_id, v_payment_id, v_purchase.id, v_alloc_amt);

        UPDATE public.purchases
        SET paid_amount = paid_amount + v_alloc_amt,
            balance_amount = GREATEST(0, total_amount - (paid_amount + v_alloc_amt)),
            payment_status = CASE
              WHEN paid_amount + v_alloc_amt >= total_amount THEN 'paid'
              WHEN paid_amount + v_alloc_amt > 0 THEN 'partially_paid'
              ELSE 'unpaid'
            END,
            updated_at = now()
        WHERE id = v_purchase.id;
      END IF;
    END IF;
  END LOOP;

  IF p_party_type = 'customer' AND p_customer_id IS NOT NULL THEN
    INSERT INTO public.ledger_entries (
      business_id, party_type, customer_id, entry_date, entry_type,
      debit, credit, reference_type, reference_id, description, created_by
    )
    VALUES (
      p_business_id, 'customer', p_customer_id, COALESCE(p_payment_date, CURRENT_DATE), 'payment_in',
      0, p_amount, 'payment', v_payment_id, 'Payment received ' || v_payment_number, v_user_id
    );
  ELSIF p_party_type = 'supplier' AND p_supplier_id IS NOT NULL THEN
    INSERT INTO public.ledger_entries (
      business_id, party_type, supplier_id, entry_date, entry_type,
      debit, credit, reference_type, reference_id, description, created_by
    )
    VALUES (
      p_business_id, 'supplier', p_supplier_id, COALESCE(p_payment_date, CURRENT_DATE), 'payment_out',
      p_amount, 0, 'payment', v_payment_id, 'Payment made ' || v_payment_number, v_user_id
    );
  END IF;

  INSERT INTO public.audit_logs (business_id, user_id, action, entity_type, entity_id, details)
  VALUES (p_business_id, v_user_id, 'create', 'payment', v_payment_id, jsonb_build_object('payment_number', v_payment_number, 'amount', p_amount));

  RETURN v_payment_id;
END;
$$;

-- ============================================================================
-- 5. MANUAL STOCK ADJUSTMENT ATOMICALLY
-- ============================================================================
CREATE OR REPLACE FUNCTION public.adjust_stock_tx(
  p_business_id UUID,
  p_variant_id UUID,
  p_quantity_change INTEGER,
  p_reason TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_settings public.business_settings%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_new_qty INTEGER;
BEGIN
  IF NOT public.is_business_member(p_business_id) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO v_settings FROM public.business_settings WHERE business_id = p_business_id;
  SELECT * INTO v_variant FROM public.product_variants WHERE id = p_variant_id AND business_id = p_business_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product variant not found'; END IF;

  v_new_qty := v_variant.available_qty + p_quantity_change;
  IF v_new_qty < 0 AND NOT v_settings.allow_negative_inventory THEN
    RAISE EXCEPTION 'Stock adjustment would result in negative inventory (%)', v_new_qty;
  END IF;

  UPDATE public.product_variants SET available_qty = v_new_qty, updated_at = now() WHERE id = p_variant_id;

  INSERT INTO public.stock_movements (
    business_id, variant_id, movement_type, quantity_change, balance_after,
    unit_cost, reference_type, reference_id, reason, created_by
  )
  VALUES (
    p_business_id, p_variant_id, 'adjustment', p_quantity_change, v_new_qty,
    v_variant.purchase_price, 'manual', NULL, COALESCE(NULLIF(TRIM(p_reason), ''), 'Manual stock adjustment'), v_user_id
  );

  INSERT INTO public.audit_logs (business_id, user_id, action, entity_type, entity_id, details)
  VALUES (p_business_id, v_user_id, 'adjust_stock', 'product_variant', p_variant_id, jsonb_build_object('change', p_quantity_change, 'new_qty', v_new_qty, 'reason', p_reason));

  RETURN v_new_qty;
END;
$$;
