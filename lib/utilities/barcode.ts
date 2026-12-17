/**
 * Code 128B Barcode Generator (SVG) & TSC TE244 TSPL2 Command Generator (203 DPI)
 * Supports 2-UP label layouts:
 * - 36 x 25 mm (Chromo 4000-label roll, 1-inch core)
 * - 38 x 25 mm (Standard 2-UP garment tag)
 */

// Code 128B encoding table (values 0..106)
const CODE128_PATTERNS: string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312",
  "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222",
  "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321",
  "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224",
  "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112",
  "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412",
  "211214", "211232", "2331112",
];

export function encodeCode128B(text: string): number[] {
  const clean = text.replace(/[^\x20-\x7E]/g, "").slice(0, 32) || "0000";
  const codes: number[] = [104]; // Start B
  let checksum = 104;

  for (let i = 0; i < clean.length; i++) {
    const val = clean.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop
  return codes;
}

export function getCode128Bars(text: string): { bars: Array<{ x: number; w: number }>; totalWidth: number } {
  const codes = encodeCode128B(text);
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 0;

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code] ?? "212222";
    for (let i = 0; i < pattern.length; i++) {
      const width = Number(pattern[i]);
      if (i % 2 === 0) {
        bars.push({ x: cursor, w: width });
      }
      cursor += width;
    }
  }

  return { bars, totalWidth: cursor };
}

export type LabelPresetId = "36x25_2up" | "38x25_2up";

export interface LabelPreset {
  id: LabelPresetId;
  name: string;
  labelWidthMm: number;
  labelHeightMm: number;
  horizontalGapMm: number;
  verticalGapMm: number;
  columns: 2;
  dpi: 203;
  dotsPerMm: 8;
}

export const LABEL_PRESETS: Record<LabelPresetId, LabelPreset> = {
  "36x25_2up": {
    id: "36x25_2up",
    name: "Chromo 36 × 25 mm (2-UP, 4000 Roll, Core 1\", TSC TE244)",
    labelWidthMm: 36,
    labelHeightMm: 25,
    horizontalGapMm: 3,
    verticalGapMm: 3,
    columns: 2,
    dpi: 203,
    dotsPerMm: 8,
  },
  "38x25_2up": {
    id: "38x25_2up",
    name: "Standard 38 × 25 mm (2-UP, 203 DPI, TSC TE244)",
    labelWidthMm: 38,
    labelHeightMm: 25,
    horizontalGapMm: 3,
    verticalGapMm: 3,
    columns: 2,
    dpi: 203,
    dotsPerMm: 8,
  },
};

export interface PrintableLabelItem {
  barcodeValue: string;
  sku: string;
  productName: string;
  size: string;
  colour: string;
  price: number;
  mrp: number;
  costPrice?: number;
  shopName: string;
}

/**
 * Encodes cost price for shopkeeper-only visibility on the right side of labels.
 * Example: ₹100 -> "0110010"
 */
export function encodeCostPrice(costPrice: number | null | undefined): string {
  const num = Math.max(0, Math.round(Number(costPrice ?? 0)));
  if (num === 0) return "";
  return `01${num}10`;
}

function sanitizeTsplText(str: string): string {
  return str.replace(/"/g, "'").replace(/[^\x20-\x7E]/g, "").trim();
}

/**
 * Shortens long garment names to fit cleanly on 36mm/38mm thermal labels.
 * Example: "T SHIRT COLLAR COTTON HALF PRINT" -> "TSHIRT COL CTN HF"
 */
export function shortenLabelName(name: string, maxLen = 13): string {
  let s = sanitizeTsplText(name).toUpperCase();
  const replacements: Array<[RegExp, string]> = [
    [/\bT[\s-]*SHIRT\b/g, "TSHIRT"],
    [/\bCOTTON\b/g, "CTN"],
    [/\bCOLLAR\b/g, "COL"],
    [/\bHALF\s+SLEEVE\b/g, "HF"],
    [/\bHALF\b/g, "HF"],
    [/\bFULL\s+SLEEVE\b/g, "FL"],
    [/\bFULL\b/g, "FL"],
    [/\bPRINTED\b/g, "PRT"],
    [/\bPRINT\b/g, "PRT"],
    [/\bFORMAL\b/g, "FRM"],
    [/\bUNDERWEAR\b/g, "U/W"],
    [/\bREGULAR\b/g, "REG"],
    [/\bSTRETCH\b/g, "STR"],
  ];
  for (const [re, rep] of replacements) {
    s = s.replace(re, rep);
  }
  s = s.replace(/\s+/g, " ").trim();
  return s.slice(0, maxLen).trim();
}

/**
 * Shortens long shop names for 36mm/38mm labels (e.g. "Sanjay Department Store" -> "SANJAY DS").
 */
export function shortenShopName(name: string, maxLen = 18): string {
  let s = sanitizeTsplText(name).toUpperCase();
  s = s
    .replace(/\bDEPARTMENTAL\s+STORE\b/g, "DS")
    .replace(/\bDEPARTMENT\s+STORE\b/g, "DS")
    .replace(/\bDEPT\.?\s+STORE\b/g, "DS")
    .replace(/\bGARMENTS?\b/g, "GRM")
    .replace(/\s+/g, " ")
    .trim();
  return s.slice(0, maxLen).trim();
}

/**
 * Generates raw TSPL2 commands for the TSC TE244 (203 DPI = 8 dots/mm)
 * printing 2-UP labels (left + right per row).
 */
export function generateTspl2UpCommands(
  labels: PrintableLabelItem[],
  preset: LabelPreset
): string {
  const dpm = preset.dotsPerMm; // 8 dots/mm at 203 DPI
  const totalWidthMm = preset.labelWidthMm * 2 + preset.horizontalGapMm;
  const col2OffsetDots = (preset.labelWidthMm + preset.horizontalGapMm) * dpm;

  const lines: string[] = [
    `SIZE ${totalWidthMm} mm, ${preset.labelHeightMm} mm`,
    `GAP ${preset.verticalGapMm} mm, 0 mm`,
    `DIRECTION 1`,
    `REFERENCE 0,0`,
    `SET TEAR ON`,
  ];

  for (let i = 0; i < labels.length; i += 2) {
    const pair = [labels[i], labels[i + 1]].filter(Boolean);
    lines.push("CLS");

    pair.forEach((lbl, colIdx) => {
      const xBase = colIdx * col2OffsetDots + 14;
      const rightEdgeX = colIdx * col2OffsetDots + preset.labelWidthMm * dpm - 28;
      const shop = shortenShopName(lbl.shopName, 16);
      const title = shortenLabelName(lbl.productName, 13);
      const sizeStr = sanitizeTsplText(lbl.size).slice(0, 6);
      const colourStr = sanitizeTsplText(lbl.colour).toUpperCase().slice(0, 12);
      const code = sanitizeTsplText(lbl.barcodeValue || lbl.sku).slice(0, 22);
      const priceStr = sanitizeTsplText(`Rs.${lbl.price}`);
      const costCode = encodeCostPrice(lbl.costPrice);

      // 1. Shop Name at top
      lines.push(`TEXT ${xBase},8,"2",0,1,1,"${shop}"`);
      // 2. Barcode (narrow 2, height 44) + vertical cost code on right
      lines.push(`BARCODE ${xBase},30,"128",44,0,0,2,2,"${code}"`);
      if (costCode) {
        lines.push(`TEXT ${rightEdgeX},28,"1",90,1,1,"${costCode}"`);
      }
      // 3. Barcode number
      lines.push(`TEXT ${xBase},80,"1",0,1,1,"${code}"`);
      // 4. Short Product name (max 13 chars = 156 dots) & Size (at +182 dots, zero overlap)
      lines.push(`TEXT ${xBase},100,"2",0,1,1,"${title}"`);
      lines.push(`TEXT ${xBase + 182},100,"3",0,1,1,"${sizeStr}"`);
      // 5. Colour (left) & Selling Price (right)
      lines.push(`TEXT ${xBase},136,"2",0,1,1,"${colourStr}"`);
      lines.push(`TEXT ${xBase + 158},136,"3",0,1,1,"${priceStr}"`);
    });

    lines.push("PRINT 1,1");
  }

  return lines.join("\r\n") + "\r\n";
}
