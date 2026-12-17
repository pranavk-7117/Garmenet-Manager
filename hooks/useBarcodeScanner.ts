"use client";

import * as React from "react";

/**
 * Plays a short confirmation beep using Web Audio API on successful barcode scan.
 */
export function playScanBeep(success = true) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = success ? 1200 : 320;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.08 : 0.2));
  } catch {
    // Ignore audio errors if blocked by browser autoplay policy
  }
}

/**
 * Global USB HID Keyboard-Wedge Barcode Scanner hook
 * Tuned for iBall WBS-650MV (rapid keystrokes < 50ms apart ending in Enter/Tab).
 */
export function useBarcodeScanner({
  onScan,
  enabled = true,
}: {
  onScan: (barcode: string) => void;
  enabled?: boolean;
}) {
  const onScanRef = React.useRef(onScan);
  React.useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  React.useEffect(() => {
    if (!enabled) return;

    let buffer = "";
    let lastTime = 0;

    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isDedicatedScannerInput = target?.dataset?.barcodeInput === "true";

      // If user is typing normally inside a textarea or regular input, ignore slow typing;
      // only intercept if it's a dedicated scanner input or rapid scanner burst.
      const now = Date.now();
      const delta = now - lastTime;
      lastTime = now;

      if (e.key === "Enter" || e.key === "Tab") {
        if (buffer.length >= 3 && (delta < 80 || isDedicatedScannerInput)) {
          e.preventDefault();
          const scanned = buffer.trim();
          buffer = "";
          if (scanned) {
            onScanRef.current(scanned);
          }
          return;
        }
        buffer = "";
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (delta > 80) {
          buffer = "";
        }
        // Only capture globally if not typing in an input/select/textarea
        const tag = target?.tagName;
        if (!tag || (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT")) {
          buffer += e.key;
        } else if (delta < 50 && !isDedicatedScannerInput) {
          buffer += e.key;
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled]);
}
