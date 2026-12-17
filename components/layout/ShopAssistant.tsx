"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Bot, Mic, MicOff, Send, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatINR, getTodayISO } from "@/lib/utilities/format";
import type { UserRole } from "@/types/database";

interface ChatMessage {
  role: "user" | "bot";
  text: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function ShopAssistant({
  businessId,
  role,
}: {
  businessId: string;
  role: UserRole;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [input, setInput] = React.useState("");
  const [listening, setListening] = React.useState(false);
  const [voiceLang, setVoiceLang] = React.useState<"en-IN" | "hi-IN">("en-IN");
  const [busy, setBusy] = React.useState(false);
  const [messages, setMessages] = React.useState<ChatMessage[]>([
    {
      role: "bot",
      text: 'Namaste! Try saying or typing: "Show today\'s sales", "Low stock", "Last bill cash to UPI", "Stock of Formal Pant", or "2 black formal pants size 36 cost 400 selling 800".',
    },
  ]);

  function addMessage(msg: ChatMessage) {
    setMessages((prev) => [...prev, msg]);
  }

  async function processCommand(raw: string) {
    const text = raw.trim();
    if (!text) return;
    addMessage({ role: "user", text });
    setBusy(true);

    try {
      const lower = text.toLowerCase();
      const supabase = createClient();

      // 1. Navigation commands
      if (lower.includes("attendance") || lower.includes("employee")) {
        router.push("/employees");
        addMessage({ role: "bot", text: "Opened Employee Attendance & Salary." });
        return;
      }
      if (lower.includes("return") || lower.includes("exchange")) {
        router.push("/returns");
        addMessage({ role: "bot", text: "Opened Returns & Exchanges." });
        return;
      }
      if (lower.includes("open billing") || lower.includes("new sale") || lower.includes("fast billing")) {
        router.push("/sales");
        addMessage({ role: "bot", text: "Opened Fast POS Billing." });
        return;
      }

      // 2. Today's sales summary
      if (lower.includes("today") && (lower.includes("sale") || lower.includes("bikri"))) {
        const today = getTodayISO();
        const { data } = await supabase
          .from("sales")
          .select("total_amount, payment_method")
          .eq("business_id", businessId)
          .eq("status", "active")
          .eq("sale_date", today);

        const bills = data ?? [];
        const total = bills.reduce((s, r) => s + Number(r.total_amount), 0);
        const cash = bills
          .filter((b) => b.payment_method === "cash")
          .reduce((s, r) => s + Number(r.total_amount), 0);
        const upi = bills
          .filter((b) => b.payment_method === "upi")
          .reduce((s, r) => s + Number(r.total_amount), 0);

        addMessage({
          role: "bot",
          text: `Today's Sales: ${formatINR(total, false)} across ${bills.length} bill(s) (Cash: ${formatINR(cash, false)}, UPI: ${formatINR(upi, false)}).`,
        });
        return;
      }

      // 3. Low stock check
      if (lower.includes("low") || lower.includes("running out")) {
        const { data } = await supabase
          .from("product_variants")
          .select("sku, size, colour, available_qty, min_stock_level, products(name)")
          .eq("business_id", businessId)
          .eq("is_archived", false);

        const low = (data ?? []).filter((v) => v.available_qty <= v.min_stock_level).slice(0, 6);
        if (low.length === 0) {
          addMessage({ role: "bot", text: "All garments have healthy stock levels." });
        } else {
          const list = low
            .map((v) => {
              const p = Array.isArray(v.products) ? v.products[0] : v.products;
              return `${p?.name ?? "Item"} (${v.size}/${v.colour}): ${v.available_qty} left`;
            })
            .join(" | ");
          addMessage({ role: "bot", text: `Low stock items: ${list}` });
        }
        return;
      }

      // 4. Last bill payment mode change ("last bill cash to upi" or "last bill upi to cash")
      if (lower.includes("last bill") && (lower.includes("upi") || lower.includes("cash"))) {
        if (role === "employee") {
          addMessage({ role: "bot", text: "Only Admin/Accountant can change past bill payment modes." });
          return;
        }
        const targetMethod = lower.includes("to upi") ? "upi" : lower.includes("to cash") ? "cash" : null;
        if (!targetMethod) {
          addMessage({ role: "bot", text: 'Say "Last bill cash to UPI" or "Last bill UPI to cash".' });
          return;
        }
        const { data: latest } = await supabase
          .from("sales")
          .select("id, invoice_number, payment_method")
          .eq("business_id", businessId)
          .eq("status", "active")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!latest) {
          addMessage({ role: "bot", text: "No active bills found." });
          return;
        }
        await supabase.from("sales").update({ payment_method: targetMethod }).eq("id", latest.id);
        router.refresh();
        addMessage({
          role: "bot",
          text: `Updated ${latest.invoice_number} from ${latest.payment_method.toUpperCase()} to ${targetMethod.toUpperCase()}.`,
        });
        return;
      }

      // 5. Stock lookup ("stock of formal pant")
      const stockMatch = lower.match(/stock\s+(?:of|for)\s+(.+)/i);
      if (stockMatch) {
        const term = stockMatch[1].trim();
        const { data } = await supabase
          .from("product_variants")
          .select("size, colour, available_qty, selling_price, products(name)")
          .eq("business_id", businessId)
          .eq("is_archived", false);

        const matches = (data ?? []).filter((v) => {
          const p = Array.isArray(v.products) ? v.products[0] : v.products;
          return (p?.name ?? "").toLowerCase().includes(term);
        });

        if (matches.length === 0) {
          addMessage({ role: "bot", text: `No stock found matching "${term}".` });
        } else {
          const summary = matches
            .slice(0, 6)
            .map((v) => {
              const p = Array.isArray(v.products) ? v.products[0] : v.products;
              return `${p?.name} (${v.size}/${v.colour}): ${v.available_qty} pcs @ ₹${v.selling_price}`;
            })
            .join(" | ");
          addMessage({ role: "bot", text: summary });
        }
        return;
      }

      // 6. Voice / natural-language Stock Entry
      // Example: "2 black formal pants size 36 cost 400 selling 800"
      const qtyMatch = lower.match(/^(\d+)\s+/);
      const costMatch = lower.match(/(?:cost|cp)\s+(\d+)/);
      const sellMatch = lower.match(/(?:selling|sell|sp)\s+(\d+)/);
      if (qtyMatch && (costMatch || sellMatch)) {
        const qty = Number(qtyMatch[1]) || 1;
        const cost = costMatch ? Number(costMatch[1]) : 0;
        const sell = sellMatch ? Number(sellMatch[1]) : cost * 2;
        const sizeMatch = lower.match(/size\s+([a-z0-9]+)/i);
        const size = sizeMatch ? sizeMatch[1].toUpperCase() : "NA";

        const knownColours = ["black", "white", "navy", "blue", "grey", "beige", "brown", "red", "green"];
        const foundColour = knownColours.find((c) => lower.includes(c)) ?? "NA";
        const colour = foundColour === "NA" ? "NA" : foundColour.charAt(0).toUpperCase() + foundColour.slice(1);

        let cleanName = text
          .replace(/^\d+\s+/, "")
          .replace(/size\s+[a-z0-9]+/gi, "")
          .replace(/(?:cost|cp)\s+\d+/gi, "")
          .replace(/(?:selling|sell|sp)\s+\d+/gi, "")
          .replace(new RegExp(`\\b${foundColour}\\b`, "gi"), "")
          .replace(/\s+/g, " ")
          .trim();
        if (!cleanName) cleanName = "Garment Item";

        const { data: prod, error: pErr } = await supabase
          .from("products")
          .insert({ business_id: businessId, name: cleanName, gst_rate: 0 })
          .select("id")
          .single();
        if (pErr) throw pErr;

        const code = `GM${Date.now().toString().slice(-6)}`;
        const { error: vErr } = await supabase.from("product_variants").insert({
          business_id: businessId,
          product_id: prod.id,
          sku: code,
          barcode: code,
          size,
          colour,
          purchase_price: cost,
          avg_cost_price: cost,
          selling_price: sell,
          mrp: sell,
          available_qty: qty,
        });
        if (vErr) throw vErr;

        router.refresh();
        addMessage({
          role: "bot",
          text: `Added ${qty} × ${cleanName} (${size}/${colour}) | CP ₹${cost} | SP ₹${sell} | Barcode: ${code}`,
        });
        return;
      }

      addMessage({
        role: "bot",
        text: 'I can help with: "Show today\'s sales", "Low stock", "Stock of <name>", "Last bill cash to UPI", "Open attendance", or "2 black formal pants size 36 cost 400 selling 800".',
      });
    } catch (err) {
      addMessage({
        role: "bot",
        text: err instanceof Error ? err.message : "Could not process command.",
      });
    } finally {
      setBusy(false);
    }
  }

  function toggleVoice() {
    if (listening) {
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      addMessage({
        role: "bot",
        text: "Voice input requires Chrome/Edge. You can type your command below!",
      });
      return;
    }
    const recognition = new Rec();
    recognition.lang = voiceLang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? "";
      setListening(false);
      if (transcript) {
        processCommand(transcript);
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  }

  return (
    <div className="no-print fixed bottom-20 right-4 z-40 lg:bottom-5">
      {!open ? (
        <Button
          onClick={() => setOpen(true)}
          className="h-12 rounded-full px-4 shadow-lg"
          title="Voice & AI Shop Assistant"
        >
          <Bot className="h-5 w-5" />
          <span className="hidden sm:inline">Shop Assistant</span>
        </Button>
      ) : (
        <div className="flex h-96 w-80 sm:w-96 flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-blue-600" />
              <span className="text-sm font-bold">Shop Assistant</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setVoiceLang((l) => (l === "en-IN" ? "hi-IN" : "en-IN"))}
                className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
              >
                {voiceLang === "en-IN" ? "EN" : "हिं"}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`rounded-xl px-3 py-2 ${
                  m.role === "user"
                    ? "ml-8 bg-blue-600 text-white"
                    : "mr-6 bg-slate-100 text-slate-800"
                }`}
              >
                {m.text}
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!input.trim() || busy) return;
              const cmd = input;
              setInput("");
              processCommand(cmd);
            }}
            className="flex items-center gap-1.5 border-t border-slate-200 p-2.5"
          >
            <Button
              type="button"
              size="icon"
              variant={listening ? "destructive" : "outline"}
              onClick={toggleVoice}
              title="Speak command (English / Hindi)"
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>
            <Input
              placeholder={listening ? "Listening..." : "Type or speak command..."}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="h-9 text-xs"
            />
            <Button type="submit" size="icon" disabled={busy}>
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
