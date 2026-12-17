-- Garment Manager: Row Level Security & Auth Helpers

-- Helper functions (SECURITY DEFINER so RLS policies stay fast and recursion-free)
CREATE OR REPLACE FUNCTION public.is_business_member(b_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.business_members
    WHERE business_id = b_id
      AND user_id = auth.uid()
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.has_business_role(b_id UUID, allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.business_members
    WHERE business_id = b_id
      AND user_id = auth.uid()
      AND is_active = true
      AND role = ANY(allowed_roles)
  );
$$;

-- Trigger to automatically create profile when user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Bootstrap a new business for the signed-in user atomically
CREATE OR REPLACE FUNCTION public.bootstrap_business_tx(
  p_name TEXT,
  p_gstin TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_state TEXT DEFAULT NULL,
  p_gst_enabled BOOLEAN DEFAULT true
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_business_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.businesses (name, gstin, phone, address, city, state, created_by)
  VALUES (p_name, NULLIF(TRIM(p_gstin), ''), NULLIF(TRIM(p_phone), ''), NULLIF(TRIM(p_address), ''), NULLIF(TRIM(p_city), ''), NULLIF(TRIM(p_state), ''), v_user_id)
  RETURNING id INTO v_business_id;

  INSERT INTO public.business_members (business_id, user_id, role, invited_by)
  VALUES (v_business_id, v_user_id, 'owner', v_user_id);

  INSERT INTO public.business_settings (business_id, gst_enabled)
  VALUES (v_business_id, p_gst_enabled);

  UPDATE public.profiles
  SET default_business_id = COALESCE(default_business_id, v_business_id),
      updated_at = now()
  WHERE id = v_user_id;

  -- Default Indian garment shop categories
  INSERT INTO public.categories (business_id, name, hsn_code, default_gst_rate) VALUES
    (v_business_id, 'T-Shirt', '6109', 0.00),
    (v_business_id, 'Shirt', '6205', 0.00),
    (v_business_id, 'Jeans', '6203', 0.00),
    (v_business_id, 'Pant', '6203', 0.00),
    (v_business_id, 'Vest', '6109', 0.00),
    (v_business_id, 'Towel', '6302', 0.00),
    (v_business_id, 'Underwear', '6107', 0.00),
    (v_business_id, 'Kurta', '6205', 0.00),
    (v_business_id, 'Track Pant', '6203', 0.00),
    (v_business_id, 'Shorts', '6203', 0.00),
    (v_business_id, 'Saree', '5407', 0.00),
    (v_business_id, 'Accessories', '6217', 0.00);

  -- Default expense categories
  INSERT INTO public.expense_categories (business_id, name, is_default) VALUES
    (v_business_id, 'Shop rent', true),
    (v_business_id, 'Electricity', true),
    (v_business_id, 'Employee salary', true),
    (v_business_id, 'Transportation', true),
    (v_business_id, 'Packaging', true),
    (v_business_id, 'Maintenance', true),
    (v_business_id, 'Food and miscellaneous', true);

  -- Default walk-in customer
  INSERT INTO public.customers (business_id, name, is_walk_in, notes)
  VALUES (v_business_id, 'Walk-in Customer', true, 'Default retail walk-in customer');

  INSERT INTO public.audit_logs (business_id, user_id, action, entity_type, entity_id, details)
  VALUES (v_business_id, v_user_id, 'create', 'business', v_business_id, jsonb_build_object('name', p_name));

  RETURN v_business_id;
END;
$$;

-- Enable RLS on all tables
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: users can view and update their own profile
CREATE POLICY "profiles_select_own" ON profiles FOR SELECT USING (id = auth.uid());
CREATE POLICY "profiles_update_own" ON profiles FOR UPDATE USING (id = auth.uid());

-- Businesses: members can view, owners can update
CREATE POLICY "businesses_select_member" ON businesses FOR SELECT USING (public.is_business_member(id));
CREATE POLICY "businesses_update_owner" ON businesses FOR UPDATE USING (public.has_business_role(id, ARRAY['owner']));

-- Business members: members can view roster; owners can manage
CREATE POLICY "members_select" ON business_members FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "members_manage_owner" ON business_members FOR ALL USING (public.has_business_role(business_id, ARRAY['owner']));

-- Business settings: members can view; owners can update
CREATE POLICY "settings_select" ON business_settings FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "settings_update_owner" ON business_settings FOR ALL USING (public.has_business_role(business_id, ARRAY['owner']));

-- Standard business-isolated CRUD policies
CREATE POLICY "customers_select" ON customers FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "customers_insert" ON customers FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "customers_update" ON customers FOR UPDATE USING (public.is_business_member(business_id));
CREATE POLICY "customers_delete_owner" ON customers FOR DELETE USING (public.has_business_role(business_id, ARRAY['owner']));

CREATE POLICY "suppliers_select" ON suppliers FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "suppliers_insert" ON suppliers FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "suppliers_update" ON suppliers FOR UPDATE USING (public.is_business_member(business_id));
CREATE POLICY "suppliers_delete_owner" ON suppliers FOR DELETE USING (public.has_business_role(business_id, ARRAY['owner']));

CREATE POLICY "categories_all" ON categories FOR ALL USING (public.is_business_member(business_id));

CREATE POLICY "products_select" ON products FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "products_insert" ON products FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "products_update" ON products FOR UPDATE USING (public.is_business_member(business_id));
CREATE POLICY "products_delete_owner" ON products FOR DELETE USING (public.has_business_role(business_id, ARRAY['owner']));

CREATE POLICY "variants_select" ON product_variants FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "variants_insert" ON product_variants FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "variants_update" ON product_variants FOR UPDATE USING (public.is_business_member(business_id));
CREATE POLICY "variants_delete_owner" ON product_variants FOR DELETE USING (public.has_business_role(business_id, ARRAY['owner']));

CREATE POLICY "sales_select" ON sales FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "sales_insert" ON sales FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "sales_update" ON sales FOR UPDATE USING (public.has_business_role(business_id, ARRAY['owner', 'accountant']));

CREATE POLICY "sale_items_select" ON sale_items FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "sale_items_insert" ON sale_items FOR INSERT WITH CHECK (public.is_business_member(business_id));

CREATE POLICY "purchases_select" ON purchases FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "purchases_insert" ON purchases FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "purchases_update" ON purchases FOR UPDATE USING (public.has_business_role(business_id, ARRAY['owner', 'accountant']));

CREATE POLICY "purchase_items_select" ON purchase_items FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "purchase_items_insert" ON purchase_items FOR INSERT WITH CHECK (public.is_business_member(business_id));

CREATE POLICY "sales_returns_select" ON sales_returns FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "sales_returns_insert" ON sales_returns FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "sales_return_items_select" ON sales_return_items FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "sales_return_items_insert" ON sales_return_items FOR INSERT WITH CHECK (public.is_business_member(business_id));

CREATE POLICY "purchase_returns_select" ON purchase_returns FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "purchase_returns_insert" ON purchase_returns FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "purchase_return_items_select" ON purchase_return_items FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "purchase_return_items_insert" ON purchase_return_items FOR INSERT WITH CHECK (public.is_business_member(business_id));

CREATE POLICY "payments_select" ON payments FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "payments_insert" ON payments FOR INSERT WITH CHECK (public.is_business_member(business_id));

CREATE POLICY "payment_allocations_select" ON payment_allocations FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "payment_allocations_insert" ON payment_allocations FOR INSERT WITH CHECK (public.is_business_member(business_id));

CREATE POLICY "expense_categories_all" ON expense_categories FOR ALL USING (public.is_business_member(business_id));
CREATE POLICY "expenses_select" ON expenses FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "expenses_insert" ON expenses FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "expenses_update" ON expenses FOR UPDATE USING (public.has_business_role(business_id, ARRAY['owner', 'accountant']));
CREATE POLICY "expenses_delete" ON expenses FOR DELETE USING (public.has_business_role(business_id, ARRAY['owner', 'accountant']));

CREATE POLICY "stock_movements_select" ON stock_movements FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "ledger_entries_select" ON ledger_entries FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "audit_logs_select" ON audit_logs FOR SELECT USING (public.has_business_role(business_id, ARRAY['owner', 'accountant']));
