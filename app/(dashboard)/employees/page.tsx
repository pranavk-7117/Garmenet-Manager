import * as React from "react";
import { createClient } from "@/lib/supabase/server";
import { getActiveBusinessContext } from "@/lib/supabase/business";
import { getTodayISO } from "@/lib/utilities/format";
import { EmployeesClient } from "@/components/tables/EmployeesClient";

async function EmployeesLoader() {
  const ctx = await getActiveBusinessContext();
  const supabase = await createClient();
  const today = getTodayISO();

  const [{ data: employees }, { data: attendance }, { data: txns }] = await Promise.all([
    supabase
      .from("employees")
      .select("id, name, mobile, role_title, monthly_salary, is_active")
      .eq("business_id", ctx.businessId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("employee_attendance")
      .select("employee_id, status")
      .eq("business_id", ctx.businessId)
      .eq("attendance_date", today),
    supabase
      .from("employee_transactions")
      .select("id, employee_id, txn_date, txn_type, amount, payment_method, notes")
      .eq("business_id", ctx.businessId)
      .order("txn_date", { ascending: false })
      .limit(50),
  ]);

  return (
    <EmployeesClient
      businessId={ctx.businessId}
      employees={employees ?? []}
      todayAttendance={(attendance ?? []) as Parameters<typeof EmployeesClient>[0]["todayAttendance"]}
      transactions={(txns ?? []) as Parameters<typeof EmployeesClient>[0]["transactions"]}
    />
  );
}

export default function EmployeesPage() {
  return (
    <React.Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading employees...</div>}>
      <EmployeesLoader />
    </React.Suspense>
  );
}
