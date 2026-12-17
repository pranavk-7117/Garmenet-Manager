"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingBag,
  PackagePlus,
  Boxes,
  Truck,
  IndianRupee,
  Receipt,
  BarChart3,
  Settings,
  Plus,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  LogOut,
  WifiOff,
  Search,
  Moon,
  Sun,
  Shirt,
  RotateCcw,
  UserCheck,
} from "lucide-react";
import { cn } from "@/lib/utilities/format";
import { createClient } from "@/lib/supabase/client";
import { ShopAssistant } from "@/components/layout/ShopAssistant";
import type { UserRole } from "@/types/database";

interface AppShellProps {
  businessId: string;
  businessName: string;
  userName: string;
  role: UserRole;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", labelHi: "डैशबोर्ड", icon: LayoutDashboard, roles: ["owner", "employee", "accountant"] },
  { href: "/sales", label: "Sales", labelHi: "बिक्री", icon: ShoppingBag, roles: ["owner", "employee", "accountant"] },
  { href: "/returns", label: "Returns & Exchanges", labelHi: "रिटर्न / एक्सचेंज", icon: RotateCcw, roles: ["owner", "employee", "accountant"] },
  { href: "/purchases", label: "Purchases", labelHi: "खरीद", icon: PackagePlus, roles: ["owner", "employee", "accountant"] },
  { href: "/inventory", label: "Inventory", labelHi: "स्टॉक", icon: Boxes, roles: ["owner", "employee", "accountant"] },
  { href: "/suppliers", label: "Suppliers", labelHi: "सप्लायर", icon: Truck, roles: ["owner", "employee", "accountant"] },
  { href: "/payments", label: "Payments & Dues", labelHi: "भुगतान / बकाया", icon: IndianRupee, roles: ["owner", "employee", "accountant"] },
  { href: "/expenses", label: "Expenses", labelHi: "खर्च", icon: Receipt, roles: ["owner", "employee", "accountant"] },
  { href: "/employees", label: "Employees", labelHi: "कर्मचारी", icon: UserCheck, roles: ["owner", "accountant"] },
  { href: "/reports", label: "Reports", labelHi: "रिपोर्ट", icon: BarChart3, roles: ["owner", "accountant"] },
  { href: "/settings", label: "Settings", labelHi: "सेटिंग्स", icon: Settings, roles: ["owner"] },
];

const QUICK_ENTRIES = [
  { label: "New Sale Invoice", href: "/sales/new" },
  { label: "New Purchase Bill", href: "/purchases/new" },
  { label: "Receive Payment", href: "/payments?action=receive" },
  { label: "Make Payment", href: "/payments?action=pay" },
  { label: "Add Product", href: "/inventory?action=new" },
  { label: "Add Expense", href: "/expenses?action=new" },
];

export function AppShell({ businessId, businessName, userName, role, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [newMenuOpen, setNewMenuOpen] = React.useState(false);
  const [darkMode, setDarkMode] = React.useState(false);
  const [lang, setLang] = React.useState<"en" | "hi">("en");
  const [globalQuery, setGlobalQuery] = React.useState("");

  React.useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const isOnline = React.useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb);
      window.addEventListener("offline", cb);
      return () => {
        window.removeEventListener("online", cb);
        window.removeEventListener("offline", cb);
      };
    },
    () => navigator.onLine,
    () => true
  );

  function toggleDarkMode() {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  function handleGlobalSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = globalQuery.trim();
    if (!q) return;
    router.push(`/inventory?q=${encodeURIComponent(q)}`);
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(role));

  return (
    <div className="flex min-h-screen bg-[var(--background)]">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "no-print fixed inset-y-0 left-0 z-50 flex flex-col border-r border-slate-200 bg-white transition-all duration-200 dark:border-slate-800 dark:bg-slate-900 lg:static",
          collapsed ? "lg:w-[70px]" : "lg:w-60",
          mobileOpen ? "w-64 translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <Link href="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Shirt className="h-4 w-4" />
            </div>
            {!collapsed && (
              <div className="truncate">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                  {businessName}
                </p>
                <p className="text-[11px] text-slate-500">Garment Manager</p>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:block"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {visibleNav.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                )}
              >
                <item.icon className={cn("h-4 w-4 shrink-0", active ? "text-blue-600" : "")} />
                {!collapsed && <span className="truncate">{lang === "hi" ? item.labelHi : item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          {!collapsed && (
            <div className="mb-2 px-2">
              <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">{userName}</p>
              <p className="text-[11px] capitalize text-slate-500">{role}</p>
            </div>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {!isOnline && (
          <div className="no-print flex items-center justify-center gap-2 bg-amber-500 px-4 py-1.5 text-xs font-medium text-white">
            <WifiOff className="h-3.5 w-3.5" />
            You are offline. Fast Billing continues working locally — bills will auto-sync when internet returns.
          </div>
        )}

        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <form onSubmit={handleGlobalSearch} className="hidden sm:block">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  placeholder="Search SKU, article, product..."
                  value={globalQuery}
                  onChange={(e) => setGlobalQuery(e.target.value)}
                  className="h-9 w-64 rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </form>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang((l) => (l === "en" ? "hi" : "en"))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              title="Switch English / Hindi"
            >
              {lang === "en" ? "EN / हिं" : "हिं / EN"}
            </button>
            <button
              type="button"
              onClick={toggleDarkMode}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              title="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Global + New Entry */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNewMenuOpen((o) => !o)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-sm font-medium text-white shadow-xs hover:bg-blue-700 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>New Entry</span>
              </button>
              {newMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setNewMenuOpen(false)} />
                  <div className="absolute right-0 z-50 mt-2 w-52 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                    {QUICK_ENTRIES.map((entry) => (
                      <Link
                        key={entry.href}
                        href={entry.href}
                        onClick={() => setNewMenuOpen(false)}
                        className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {entry.label}
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 pb-20 sm:p-6 lg:pb-8">{children}</main>

        <ShopAssistant businessId={businessId} role={role} />

        {/* Mobile Bottom Quick Bar */}
        <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white py-2 dark:border-slate-800 dark:bg-slate-900 lg:hidden">
          {[
            { href: "/dashboard", label: "Home", icon: LayoutDashboard },
            { href: "/sales/new", label: "New Sale", icon: Plus },
            { href: "/inventory", label: "Stock", icon: Boxes },
            { href: "/payments", label: "Dues", icon: IndianRupee },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              <item.icon className="h-5 w-5" />
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
