"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, UserCheck, IndianRupee } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatINR, formatDateIN, getTodayISO } from "@/lib/utilities/format";

interface EmployeeRow {
  id: string;
  name: string;
  mobile: string | null;
  role_title: string | null;
  monthly_salary: number;
  is_active: boolean;
}

interface AttendanceRow {
  employee_id: string;
  status: "present" | "half_day" | "absent" | "leave";
}

interface EmpTxnRow {
  id: string;
  employee_id: string;
  txn_date: string;
  txn_type: "salary" | "advance" | "loan" | "repayment";
  amount: number;
  payment_method: string;
  notes: string | null;
}

export function EmployeesClient({
  businessId,
  employees,
  todayAttendance,
  transactions,
}: {
  businessId: string;
  employees: EmployeeRow[];
  todayAttendance: AttendanceRow[];
  transactions: EmpTxnRow[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<"attendance" | "finance">("attendance");

  const [addOpen, setAddOpen] = React.useState(false);
  const [empName, setEmpName] = React.useState("");
  const [empMobile, setEmpMobile] = React.useState("");
  const [empRole, setEmpRole] = React.useState("Salesperson");
  const [empSalary, setEmpSalary] = React.useState("12000");

  const [txnOpen, setTxnOpen] = React.useState(false);
  const [txnEmpId, setTxnEmpId] = React.useState(employees[0]?.id ?? "");
  const [txnType, setTxnType] = React.useState<"salary" | "advance" | "loan" | "repayment">("salary");
  const [txnAmount, setTxnAmount] = React.useState("");
  const [txnMethod, setTxnMethod] = React.useState("cash");
  const [txnNotes, setTxnNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const attMap = new Map(todayAttendance.map((a) => [a.employee_id, a.status]));
  const today = getTodayISO();

  async function markAttendance(employeeId: string, status: "present" | "half_day" | "absent") {
    const supabase = createClient();
    const { error } = await supabase.from("employee_attendance").upsert(
      {
        business_id: businessId,
        employee_id: employeeId,
        attendance_date: today,
        status,
      },
      { onConflict: "employee_id,attendance_date" }
    );
    if (error) {
      toast(error.message, "error");
      return;
    }
    toast(`Marked ${status.replace("_", " ")}`);
    router.refresh();
  }

  async function handleAddEmployee(e: React.FormEvent) {
    e.preventDefault();
    if (!empName.trim()) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("employees").insert({
        business_id: businessId,
        name: empName.trim(),
        mobile: empMobile.trim() || null,
        role_title: empRole.trim() || "Salesperson",
        monthly_salary: Number(empSalary) || 0,
      });
      if (error) throw error;
      toast("Employee added");
      setAddOpen(false);
      setEmpName("");
      setEmpMobile("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to add employee", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveTxn(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(txnAmount);
    if (!txnEmpId || !Number.isFinite(amt) || amt <= 0) {
      toast("Select employee and valid amount", "error");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("employee_transactions").insert({
        business_id: businessId,
        employee_id: txnEmpId,
        txn_date: today,
        txn_type: txnType,
        amount: amt,
        payment_method: txnMethod,
        notes: txnNotes.trim() || null,
      });
      if (error) throw error;
      toast("Employee payment recorded");
      setTxnOpen(false);
      setTxnAmount("");
      setTxnNotes("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to record payment", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Employees</h1>
          <p className="text-sm text-slate-500">Daily attendance, salaries, advances, and loans</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setTxnOpen(true)} disabled={employees.length === 0}>
            <IndianRupee className="h-4 w-4" /> Pay Salary / Advance
          </Button>
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" /> Add Employee
          </Button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setTab("attendance")}
          className={`rounded-lg px-4 py-2 text-sm font-medium cursor-pointer ${
            tab === "attendance" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          Today&apos;s Attendance ({formatDateIN(today)})
        </button>
        <button
          type="button"
          onClick={() => setTab("finance")}
          className={`rounded-lg px-4 py-2 text-sm font-medium cursor-pointer ${
            tab === "finance" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          Salary &amp; Advances
        </button>
      </div>

      {tab === "attendance" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-blue-600" /> Staff Attendance
            </CardTitle>
          </CardHeader>
          <CardContent>
            {employees.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No employees added yet. Click &ldquo;Add Employee&rdquo; to start.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {employees.map((emp) => {
                  const status = attMap.get(emp.id);
                  return (
                    <div
                      key={emp.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="font-semibold">{emp.name}</p>
                        <p className="text-xs text-slate-500">
                          {emp.role_title} · Salary: {formatINR(emp.monthly_salary, false)}/mo
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        {(["present", "half_day", "absent"] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => markAttendance(emp.id, s)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                              status === s
                                ? s === "present"
                                  ? "bg-emerald-600 text-white"
                                  : s === "half_day"
                                  ? "bg-amber-500 text-white"
                                  : "bg-red-600 text-white"
                                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            {s.replace("_", " ")}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Salary, Advance &amp; Loan History</CardTitle>
          </CardHeader>
          <CardContent>
            {transactions.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No payments recorded yet.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Date</th>
                    <th className="py-2">Employee</th>
                    <th className="py-2">Type</th>
                    <th className="py-2">Notes</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.map((t) => {
                    const emp = employees.find((e) => e.id === t.employee_id);
                    return (
                      <tr key={t.id}>
                        <td className="py-2.5">{formatDateIN(t.txn_date)}</td>
                        <td className="py-2.5 font-medium">{emp?.name ?? "-"}</td>
                        <td className="py-2.5">
                          <Badge variant={t.txn_type === "repayment" ? "success" : "info"}>
                            {t.txn_type}
                          </Badge>
                        </td>
                        <td className="py-2.5 text-slate-600">{t.notes ?? "-"}</td>
                        <td className="py-2.5 text-right font-semibold">{formatINR(t.amount, false)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={addOpen} onClose={() => setAddOpen(false)} title="Add Employee">
        <form onSubmit={handleAddEmployee} className="space-y-4">
          <div>
            <Label required>Employee Name</Label>
            <Input autoFocus required value={empName} onChange={(e) => setEmpName(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Mobile</Label>
              <Input value={empMobile} onChange={(e) => setEmpMobile(e.target.value)} />
            </div>
            <div>
              <Label>Role</Label>
              <Input value={empRole} onChange={(e) => setEmpRole(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Monthly Salary (₹)</Label>
            <Input type="number" value={empSalary} onChange={(e) => setEmpSalary(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save Employee"}</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={txnOpen} onClose={() => setTxnOpen(false)} title="Record Salary / Advance">
        <form onSubmit={handleSaveTxn} className="space-y-4">
          <div>
            <Label required>Employee</Label>
            <Select value={txnEmpId} onChange={(e) => setTxnEmpId(e.target.value)}>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Type</Label>
              <Select value={txnType} onChange={(e) => setTxnType(e.target.value as typeof txnType)}>
                <option value="salary">Salary</option>
                <option value="advance">Advance</option>
                <option value="loan">Loan</option>
                <option value="repayment">Loan Repayment</option>
              </Select>
            </div>
            <div>
              <Label required>Amount (₹)</Label>
              <Input type="number" required autoFocus value={txnAmount} onChange={(e) => setTxnAmount(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Method</Label>
              <Select value={txnMethod} onChange={(e) => setTxnMethod(e.target.value)}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
              </Select>
            </div>
            <div>
              <Label>Notes</Label>
              <Input value={txnNotes} onChange={(e) => setTxnNotes(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setTxnOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save Payment"}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
