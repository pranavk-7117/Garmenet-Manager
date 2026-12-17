import Link from "next/link";
import { Shirt, CheckCircle2, ArrowRight, ShieldCheck, Smartphone, BarChart3 } from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Shirt className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight">Garment Manager</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Start Free
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <div className="max-w-3xl">
          <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
            Built for Indian Garment Shops
          </span>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Billing, inventory, and accounting for your garment shop — in the cloud.
          </h1>
          <p className="mt-4 text-lg text-slate-600">
            Manage retail & wholesale invoices, size & colour variants, GST, customer dues,
            supplier ledgers, and daily expenses from any computer or mobile phone.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-base font-medium text-white hover:bg-blue-700"
            >
              Open Dashboard <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-6 py-3 text-base font-medium text-slate-800 hover:bg-slate-50"
            >
              Sign in to Existing Shop
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: CheckCircle2,
              title: "Fast Billing & GST",
              desc: "Create multi-item retail or wholesale bills in seconds with auto-stock deduction, A4/thermal print, and WhatsApp share.",
            },
            {
              icon: Smartphone,
              title: "Size & Colour Variants",
              desc: "Track stock by article number, SKU, size, and colour with low-stock alerts and weighted-average costing.",
            },
            {
              icon: BarChart3,
              title: "Accurate Ledgers & P&L",
              desc: "Automatic customer & supplier ledgers, partial payment allocations, and COGS-based Profit & Loss reports.",
            },
          ].map((f) => (
            <div
              key={f.title}
              className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
            >
              <f.icon className="h-6 w-6 text-blue-600" />
              <h2 className="mt-3 text-base font-semibold text-slate-900">{f.title}</h2>
              <p className="mt-1.5 text-sm text-slate-600">{f.desc}</p>
            </div>
          ))}
        </div>

        <div className="mt-12 flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <span>Secured with PostgreSQL Row Level Security &amp; atomic transactions.</span>
        </div>
      </main>
    </div>
  );
}
