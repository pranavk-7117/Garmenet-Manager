-- Garment Manager: Returns & Purchase Cancellation Atomic RPCs

CREATE OR REPLACE FUNCTION public.cancel_purchase_tx(p_purchase_id UUID, p_reason TEXT DEFAULT 'Cancelled by user')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_purchase public.purchases%ROWTYPE;
  v_item public.purchase_items%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_new_qty INTEGER;
BEGIN
  SELECT * INTO v_purchase FROM public.purchases WHERE id = p_purchase_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase not found'; END IF;
  IF NOT public.has_business_role(v_purchase.business_id, ARRAY['owner', 'accountant']) THEN
    RAISE EXCEPTION 'Only owners or accountants can cancel purchases';
  END IF;
  IF v_purchase.status = 'cancelled' THEN
    RAISE EXCEPTION 'Purchase is already cancelled';
  END IF;

  UPDATE public.purchases
  SET status = 'cancelled', payment_status = 'cancelled', balance_amount = 0, updated_by = v_user_id, updated_at = now()
  WHERE id = p_purchase_id;

  FOR v_item IN SELECT * FROM public.purchase_items WHERE purchase_id = p_purchase_id
  LOOP
    IF v_item.variant_id IS NOT NULL THEN
      SELECT * INTO v_variant FROM public.product_variants WHERE id = v_item.variant_id FOR UPDATE;
      IF FOUND THEN
        v_new_qty := GREATEST(0, v_variant.available_qty - v_item.quantity);
        UPDATE public.product_variants SET available_qty = v_new_qty, updated_at = now() WHERE id = v_variant.id;
        INSERT INTO public.stock_movements (
          business_id, variant_id, movement_type, quantity_change, balance_after,
          unit_cost, reference_type, reference_id, reason, created_by
        )
        VALUES (
          v_purchase.business_id, v_variant.id, 'purchase_cancel', -v_item.quantity, v_new_qty,
          v_item.purchase_rate, 'purchase', p_purchase_id, 'Cancelled ' || v_purchase.purchase_number || ': ' || COALESCE(p_reason, ''), v_user_id
        );
      END IF;
    END IF;
  END LOOP;

  IF v_purchase.supplier_id IS NOT NULL THEN
    INSERT INTO public.ledger_entries (
      business_id, party_type, supplier_id, entry_date, entry_type,
      debit, credit, reference_type, reference_id, description, created_by
    )
    VALUES (
      v_purchase.business_id, 'supplier', v_purchase.supplier_id, CURRENT_DATE, 'purchase_cancel',
      v_purchase.total_amount, 0, 'purchase', p_purchase_id, 'Reversal of cancelled ' || v_purchase.purchase_number, v_user_id
    );
  END IF;

  INSERT INTO public.audit_logs (business_id, user_id, action, entity_type, entity_id, details)
  VALUES (v_purchase.business_id, v_user_id, 'cancel', 'purchase', p_purchase_id, jsonb_build_object('purchase_number', v_purchase.purchase_number, 'reason', p_reason));
END;
$$;

CREATE OR REPLACE FUNCTION public.create_sales_return_tx(
  p_business_id UUID,
  p_sale_id UUID,
  p_customer_id UUID,
  p_return_date DATE,
  p_refund_method TEXT,
  p_reason TEXT,
  p_items JSONB -- [{variant_id, product_name, size, colour, quantity, unit_price, line_total}]
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_return_id UUID;
  v_return_number TEXT;
  v_total_amount NUMERIC(14,2) := 0;
  v_item JSONB;
  v_variant public.product_variants%ROWTYPE;
  v_new_qty INTEGER;
BEGIN
  IF NOT public.is_business_member(p_business_id) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Return must contain at least one item'; END IF;

  v_return_number := 'SR-' || to_char(now(), 'YYYYMMDDHH24MISS');

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_total_amount := v_total_amount + (v_item->>'line_total')::NUMERIC(14,2);
  END LOOP;

  INSERT INTO public.sales_returns (
    business_id, return_number, sale_id, customer_id, return_date,
    total_amount, refund_method, reason, created_by
  )
  VALUES (
    p_business_id, v_return_number, p_sale_id, p_customer_id, COALESCE(p_return_date, CURRENT_DATE),
    v_total_amount, COALESCE(p_refund_method, 'credit_note'), NULLIF(TRIM(p_reason), ''), v_user_id
  )
  RETURNING id INTO v_return_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF (v_item->>'variant_id') IS NOT NULL AND (v_item->>'variant_id') <> '' THEN
      SELECT * INTO v_variant FROM public.product_variants WHERE id = (v_item->>'variant_id')::UUID AND business_id = p_business_id FOR UPDATE;
      IF FOUND THEN
        v_new_qty := v_variant.available_qty + (v_item->>'quantity')::INTEGER;
        UPDATE public.product_variants SET available_qty = v_new_qty, updated_at = now() WHERE id = v_variant.id;
        INSERT INTO public.stock_movements (
          business_id, variant_id, movement_type, quantity_change, balance_after,
          unit_cost, reference_type, reference_id, reason, created_by
        )
        VALUES (
          p_business_id, v_variant.id, 'sales_return', (v_item->>'quantity')::INTEGER, v_new_qty,
          v_variant.purchase_price, 'sales_return', v_return_id, 'Sales Return ' || v_return_number, v_user_id
        );
      END IF;
    END IF;

    INSERT INTO public.sales_return_items (
      business_id, sales_return_id, variant_id, product_name, size, colour, quantity, unit_price, line_total
    )
    VALUES (
      p_business_id, v_return_id, NULLIF(v_item->>'variant_id', '')::UUID,
      v_item->>'product_name', v_item->>'size', v_item->>'colour',
      (v_item->>'quantity')::INTEGER, (v_item->>'unit_price')::NUMERIC(14,2), (v_item->>'line_total')::NUMERIC(14,2)
    );
  END LOOP;

  IF p_customer_id IS NOT NULL THEN
    INSERT INTO public.ledger_entries (
      business_id, party_type, customer_id, entry_date, entry_type,
      debit, credit, reference_type, reference_id, description, created_by
    )
    VALUES (
      p_business_id, 'customer', p_customer_id, COALESCE(p_return_date, CURRENT_DATE), 'sales_return',
      0, v_total_amount, 'sales_return', v_return_id, 'Sales Return ' || v_return_number, v_user_id
    );
  END IF;

  INSERT INTO public.audit_logs (business_id, user_id, action, entity_type, entity_id, details)
  VALUES (p_business_id, v_user_id, 'create', 'sales_return', v_return_id, jsonb_build_object('return_number', v_return_number, 'total_amount', v_total_amount));

  RETURN v_return_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_purchase_return_tx(
  p_business_id UUID,
  p_purchase_id UUID,
  p_supplier_id UUID,
  p_return_date DATE,
  p_settlement_method TEXT,
  p_reason TEXT,
  p_items JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_return_id UUID;
  v_return_number TEXT;
  v_total_amount NUMERIC(14,2) := 0;
  v_item JSONB;
  v_variant public.product_variants%ROWTYPE;
  v_new_qty INTEGER;
BEGIN
  IF NOT public.is_business_member(p_business_id) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Return must contain at least one item'; END IF;

  v_return_number := 'PR-' || to_char(now(), 'YYYYMMDDHH24MISS');

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_total_amount := v_total_amount + (v_item->>'line_total')::NUMERIC(14,2);
  END LOOP;

  INSERT INTO public.purchase_returns (
    business_id, return_number, purchase_id, supplier_id, return_date,
    total_amount, settlement_method, reason, created_by
  )
  VALUES (
    p_business_id, v_return_number, p_purchase_id, p_supplier_id, COALESCE(p_return_date, CURRENT_DATE),
    v_total_amount, COALESCE(p_settlement_method, 'debit_note'), NULLIF(TRIM(p_reason), ''), v_user_id
  )
  RETURNING id INTO v_return_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF (v_item->>'variant_id') IS NOT NULL AND (v_item->>'variant_id') <> '' THEN
      SELECT * INTO v_variant FROM public.product_variants WHERE id = (v_item->>'variant_id')::UUID AND business_id = p_business_id FOR UPDATE;
      IF FOUND THEN
        v_new_qty := GREATEST(0, v_variant.available_qty - (v_item->>'quantity')::INTEGER);
        UPDATE public.product_variants SET available_qty = v_new_qty, updated_at = now() WHERE id = v_variant.id;
        INSERT INTO public.stock_movements (
          business_id, variant_id, movement_type, quantity_change, balance_after,
          unit_cost, reference_type, reference_id, reason, created_by
        )
        VALUES (
          p_business_id, v_variant.id, 'purchase_return', -((v_item->>'quantity')::INTEGER), v_new_qty,
          v_variant.purchase_price, 'purchase_return', v_return_id, 'Purchase Return ' || v_return_number, v_user_id
        );
      END IF;
    END IF;

    INSERT INTO public.purchase_return_items (
      business_id, purchase_return_id, variant_id, product_name, size, colour, quantity, unit_price, line_total
    )
    VALUES (
      p_business_id, v_return_id, NULLIF(v_item->>'variant_id', '')::UUID,
      v_item->>'product_name', v_item->>'size', v_item->>'colour',
      (v_item->>'quantity')::INTEGER, (v_item->>'unit_price')::NUMERIC(14,2), (v_item->>'line_total')::NUMERIC(14,2)
    );
  END LOOP;

  IF p_supplier_id IS NOT NULL THEN
    INSERT INTO public.ledger_entries (
      business_id, party_type, supplier_id, entry_date, entry_type,
      debit, credit, reference_type, reference_id, description, created_by
    )
    VALUES (
      p_business_id, 'supplier', p_supplier_id, COALESCE(p_return_date, CURRENT_DATE), 'purchase_return',
      v_total_amount, 0, 'purchase_return', v_return_id, 'Purchase Return ' || v_return_number, v_user_id
    );
  END IF;

  INSERT INTO public.audit_logs (business_id, user_id, action, entity_type, entity_id, details)
  VALUES (p_business_id, v_user_id, 'create', 'purchase_return', v_return_id, jsonb_build_object('return_number', v_return_number, 'total_amount', v_total_amount));

  RETURN v_return_id;
END;
$$;
