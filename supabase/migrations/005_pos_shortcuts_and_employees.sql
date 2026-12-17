-- Garment Manager: One-Click Expense Shortcuts & Employee Management

CREATE TABLE IF NOT EXISTS expense_shortcuts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  category_name TEXT NOT NULL,
  default_amount NUMERIC(14,2), -- NULL means prompt user to enter amount (e.g., Employee Tea)
  payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'card')),
  vendor_or_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mobile TEXT,
  role_title TEXT DEFAULT 'Salesperson',
  monthly_salary NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  joining_date DATE DEFAULT CURRENT_DATE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employee_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL CHECK (status IN ('present', 'half_day', 'absent', 'leave')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS employee_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  txn_date DATE NOT NULL DEFAULT CURRENT_DATE,
  txn_type TEXT NOT NULL CHECK (txn_type IN ('salary', 'advance', 'loan', 'repayment')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'upi', 'bank_transfer')),
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expense_shortcuts_business ON expense_shortcuts(business_id);
CREATE INDEX IF NOT EXISTS idx_employees_business ON employees(business_id);
CREATE INDEX IF NOT EXISTS idx_employee_attendance_date ON employee_attendance(business_id, attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_employee_txns_employee ON employee_transactions(employee_id, txn_date DESC);

ALTER TABLE expense_shortcuts ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "expense_shortcuts_all" ON expense_shortcuts FOR ALL USING (public.is_business_member(business_id));
CREATE POLICY "employees_all" ON employees FOR ALL USING (public.is_business_member(business_id));
CREATE POLICY "employee_attendance_all" ON employee_attendance FOR ALL USING (public.is_business_member(business_id));
CREATE POLICY "employee_transactions_all" ON employee_transactions FOR ALL USING (public.is_business_member(business_id));

GRANT ALL ON expense_shortcuts, employees, employee_attendance, employee_transactions TO authenticated, service_role;
