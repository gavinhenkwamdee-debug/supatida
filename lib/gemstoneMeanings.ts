// Fixed, global "meaning" system for the gemstone configurator — 3
// categories x 6 meanings each, every meaning mapped to one gemstone. Not
// admin-editable (per the spec this list is shared across every custom
// ring), so it lives as a plain data table rather than in the DB.

import type { GroupKind } from "./customRings";

export type MeaningCategory = "wish" | "strength" | "balance";

// Mock swatch photos — reused from the real gem/diamond images already
// uploaded for the "Ring Silver" custom ring (custom-rings/4) rather than
// flat color placeholders. Picked by closest real color match; several
// meanings across different categories share a photo since there are only
// 11 real images to cover 18 meanings — swap for dedicated per-meaning
// photography later via this same field.
const R2 = "https://pub-076d011185444143808e71224b8e088f.r2.dev/custom-rings/";
const GEM_YELLOW = `${R2}ring-1785744138278.png`; // Butsarakham
const GEM_PINK = `${R2}ring-1785745003429.png`; // Plaoi Chompoo
const GEM_GREEN = `${R2}ring-1785744247433.png`; // Khieo Song
const GEM_ORANGE = `${R2}ring-1785744823668.png`; // Padparadscha
const GEM_BLUE = `${R2}ring-1785744279338.png`; // Phailin
const GEM_PURPLE = `${R2}ring-1785744372089.png`; // Purple Sapphire
const GEM_RED = `${R2}ring-1785744091294.png`; // Ruby
const DIAMOND_PRINCESS = `${R2}ring-1786867836873.png`;
// Isolated-on-white studio photos supplied directly by the admin (not R2 —
// plain static files) for a consistent look across shapes.
const DIAMOND_ROUND = "/diamond-shapes/round.webp";
const DIAMOND_PEAR = "/diamond-shapes/pear.webp";
const DIAMOND_OVAL = "/diamond-shapes/oval.webp";
const DIAMOND_EMERALD = "/diamond-shapes/emerald.webp";
const DIAMOND_HEART = "/diamond-shapes/heart.webp";
const DIAMOND_MARQUISE = "/diamond-shapes/marquise.webp";
// These 4 shapes' source photos crop the gem close to the frame edge —
// great for the overlay (more resolution on the gem itself), but in the
// small round swatch/shape-picker circle (object-fit: cover) that makes
// the gem fill the circle edge-to-edge, inconsistently larger than
// round/princess/marquise's own photos, which have more natural padding.
// These padded variants exist purely to match that look in swatch/picker
// circles; overlay rendering on the ring photo still uses the originals.
const DIAMOND_PEAR_SWATCH = "/diamond-shapes/pear-swatch.webp";
const DIAMOND_OVAL_SWATCH = "/diamond-shapes/oval-swatch.webp";
const DIAMOND_EMERALD_SWATCH = "/diamond-shapes/emerald-swatch.webp";
const DIAMOND_HEART_SWATCH = "/diamond-shapes/heart-swatch.webp";

// Swatch+overlay pairs for the diamond-shape sub-picker shown when a
// meaning's gemstone is "Diamond" (currently just ACHIEVEMENT). Princess
// still uses the original R2 photography (no replacement supplied yet);
// Baguette has no photo yet either, so it's left out here.
export const DIAMOND_SHAPE_IMAGES: Record<string, { swatchImage: string; overlayImage: string }> = {
  round: { swatchImage: DIAMOND_ROUND, overlayImage: DIAMOND_ROUND },
  pear: { swatchImage: DIAMOND_PEAR_SWATCH, overlayImage: DIAMOND_PEAR },
  princess: { swatchImage: DIAMOND_PRINCESS, overlayImage: `${R2}ring-1786867839830.png` },
  oval: { swatchImage: DIAMOND_OVAL_SWATCH, overlayImage: DIAMOND_OVAL },
  emerald: { swatchImage: DIAMOND_EMERALD_SWATCH, overlayImage: DIAMOND_EMERALD },
  heart: { swatchImage: DIAMOND_HEART_SWATCH, overlayImage: DIAMOND_HEART },
  marquise: { swatchImage: DIAMOND_MARQUISE, overlayImage: DIAMOND_MARQUISE },
};

export interface Meaning {
  key: string;
  category: MeaningCategory;
  labelTh: string;
  labelEn: string;
  gemstone: string;
  swatchColor: string;
  swatchImage: string;
  standalone: string;
  // Wish meanings only — the lead clause when combined with another category.
  sentence?: string;
  // Strength/Balance meanings only — the trailing clause appended to a wish,
  // or (with the leading connector word stripped) folded into the
  // strength+balance-only template.
  connector?: string;
}

export const WISH_MEANINGS: Meaning[] = [
  {
    key: "CAREER", category: "wish", labelTh: "ความก้าวหน้าในงาน", labelEn: "CAREER",
    gemstone: "Emerald", swatchColor: "#1F6B4D", swatchImage: GEM_GREEN,
    standalone: "อยากเห็นตัวเองเติบโตและก้าวหน้าในเส้นทางการงาน",
    sentence: "อยากเติบโตและก้าวหน้าในเส้นทางการงาน",
  },
  {
    key: "WEALTH", category: "wish", labelTh: "ความมั่งคั่ง", labelEn: "WEALTH",
    gemstone: "Yellow Sapphire", swatchColor: "#E8C547", swatchImage: GEM_YELLOW,
    standalone: "อยากสร้างความมั่งคั่งและความมั่นคงให้กับชีวิต",
    sentence: "อยากสร้างความมั่งคั่งและความมั่นคงให้กับชีวิต",
  },
  {
    key: "RELATIONSHIP", category: "wish", labelTh: "ความสัมพันธ์", labelEn: "RELATIONSHIP",
    gemstone: "Pink Tourmaline", swatchColor: "#E8A0BF", swatchImage: GEM_PINK,
    standalone: "อยากให้ความสัมพันธ์ที่สำคัญเติบโตและดีขึ้น",
    sentence: "อยากดูแลให้ความสัมพันธ์ที่สำคัญเติบโตขึ้น",
  },
  {
    key: "HEALTH", category: "wish", labelTh: "สุขภาพ", labelEn: "HEALTH",
    gemstone: "Garnet", swatchColor: "#7B2D3E", swatchImage: GEM_RED,
    standalone: "อยากดูแลสุขภาพและความเป็นอยู่ที่ดีให้คงอยู่",
    sentence: "อยากรักษาสุขภาพและความเป็นอยู่ที่ดีไว้",
  },
  {
    key: "ACHIEVEMENT", category: "wish", labelTh: "ความสำเร็จ", labelEn: "ACHIEVEMENT",
    gemstone: "Diamond", swatchColor: "#EDEDED", swatchImage: DIAMOND_ROUND,
    standalone: "อยากไปให้ถึงเป้าหมายและสิ่งที่ตั้งใจไว้",
    sentence: "อยากไปให้ถึงเป้าหมายที่ตั้งใจ",
  },
  {
    key: "LEARNING", category: "wish", labelTh: "การเรียนรู้", labelEn: "LEARNING",
    gemstone: "Zircon", swatchColor: "#CFE8E8", swatchImage: DIAMOND_OVAL,
    standalone: "อยากเปิดรับความรู้ ประสบการณ์ และสิ่งใหม่ ๆ อยู่เสมอ",
    sentence: "อยากเปิดรับการเรียนรู้และการเติบโตอยู่เสมอ",
  },
];

export const STRENGTH_MEANINGS: Meaning[] = [
  {
    key: "CONFIDENT", category: "strength", labelTh: "มั่นใจ", labelEn: "CONFIDENT",
    gemstone: "Ruby", swatchColor: "#9B2242", swatchImage: GEM_RED,
    standalone: "พร้อมก้าวไปข้างหน้าด้วยความมั่นใจในตัวเอง",
    connector: "ด้วยความมั่นใจในตัวเอง",
  },
  {
    key: "FOCUSED", category: "strength", labelTh: "มีสมาธิ", labelEn: "FOCUSED",
    gemstone: "Amethyst", swatchColor: "#8B6BB1", swatchImage: GEM_PURPLE,
    standalone: "มีสมาธิและความชัดเจนกับสิ่งที่สำคัญ",
    connector: "ด้วยสมาธิและความชัดเจน",
  },
  {
    key: "DETERMINED", category: "strength", labelTh: "มุ่งมั่น", labelEn: "DETERMINED",
    gemstone: "Blue Sapphire", swatchColor: "#1E4B8C", swatchImage: GEM_BLUE,
    standalone: "มีความมุ่งมั่นและแน่วแน่กับสิ่งที่เลือก",
    connector: "ด้วยความมุ่งมั่นและแน่วแน่",
  },
  {
    key: "BRAVE", category: "strength", labelTh: "กล้าหาญ", labelEn: "BRAVE",
    gemstone: "Violette Sapphire", swatchColor: "#4F8A5B", swatchImage: GEM_GREEN,
    standalone: "กล้าที่จะเผชิญสิ่งใหม่และก้าวผ่านความไม่แน่นอน",
    connector: "ด้วยความกล้าที่จะก้าวต่อ",
  },
  {
    key: "EXPRESSIVE", category: "strength", labelTh: "กล้าแสดงออก", labelEn: "EXPRESSIVE",
    gemstone: "Blue Topaz", swatchColor: "#6FB7D9", swatchImage: DIAMOND_PRINCESS,
    standalone: "กล้าสื่อสารความคิด ความรู้สึก และตัวตนของตัวเอง",
    connector: "ด้วยความกล้าที่จะสื่อสารความเป็นตัวเอง",
  },
  {
    key: "ENDURING", category: "strength", labelTh: "อดทน", labelEn: "ENDURING",
    gemstone: "Jade", swatchColor: "#4A7862", swatchImage: DIAMOND_PEAR,
    standalone: "มีความอดทนและพร้อมยืนระยะกับสิ่งที่สำคัญ",
    connector: "ด้วยความอดทนและความแข็งแรงภายใน",
  },
];

export const BALANCE_MEANINGS: Meaning[] = [
  {
    key: "PEACE", category: "balance", labelTh: "ความสงบ", labelEn: "PEACE",
    gemstone: "Aquamarine", swatchColor: "#A8D8D8", swatchImage: GEM_BLUE,
    standalone: "พร้อมรักษาความสงบให้ยังมีที่อยู่ในทุกวัน",
    connector: "พร้อมรักษาความสงบไว้ระหว่างทาง",
  },
  {
    key: "JOY", category: "balance", labelTh: "ความสุข", labelEn: "JOY",
    gemstone: "Citrine", swatchColor: "#E0A84A", swatchImage: GEM_ORANGE,
    standalone: "ไม่ลืมเก็บความสุขเล็ก ๆ ไว้ในทุกวัน",
    connector: "โดยไม่ลืมเก็บความสุขไว้ในทุกวัน",
  },
  {
    key: "INDEPENDENT", category: "balance", labelTh: "ยืนได้ด้วยตัวเอง", labelEn: "INDEPENDENT",
    gemstone: "Spinel", swatchColor: "#C25B6E", swatchImage: GEM_PINK,
    standalone: "ยังคงยืนได้ด้วยตัวเองและเลือกเส้นทางของตัวเอง",
    connector: "พร้อมยืนได้ด้วยตัวเอง",
  },
  {
    key: "MOTIVATED", category: "balance", labelTh: "มีแรงใจ", labelEn: "MOTIVATED",
    gemstone: "Peridot", swatchColor: "#A8C24C", swatchImage: GEM_GREEN,
    standalone: "ยังมีแรงใจที่จะลงมือและเดินหน้าต่อ",
    connector: "และยังมีแรงใจที่จะเดินหน้าต่อ",
  },
  {
    key: "ENERGETIC", category: "balance", labelTh: "ความกระตือรือร้น", labelEn: "ENERGETIC",
    gemstone: "Orange Sapphire", swatchColor: "#E08A3C", swatchImage: GEM_YELLOW,
    standalone: "รักษาพลังและความกระตือรือร้นในการใช้ชีวิต",
    connector: "พร้อมรักษาพลังและความกระตือรือร้นไว้",
  },
  {
    key: "PRESENT", category: "balance", labelTh: "อยู่กับปัจจุบัน", labelEn: "PRESENT",
    gemstone: "Cat's Eye Chrysoberyl", swatchColor: "#C9B94A", swatchImage: DIAMOND_OVAL,
    standalone: "กลับมาอยู่กับสิ่งที่อยู่ตรงหน้าและช่วงเวลานี้",
    connector: "พร้อมกลับมาอยู่กับสิ่งที่อยู่ตรงหน้า",
  },
];

export const MEANINGS_BY_CATEGORY: Record<MeaningCategory, Meaning[]> = {
  wish: WISH_MEANINGS,
  strength: STRENGTH_MEANINGS,
  balance: BALANCE_MEANINGS,
};

// The ring's own "power" groups double as the meaning picker — main_power is
// YOUR WISH, secondary_power is YOUR STRENGTH, tertiary_power is YOUR
// BALANCE. Shared between the customer-facing configurator and the admin
// form so both agree on which choice is "the diamond one". Exported so the
// gem-price bulk-update route (app/api/admin/custom-rings/apply-gem-prices)
// can reuse the same kind-to-category mapping instead of a third copy.
export const POWER_KIND_TO_MEANING_CATEGORY: Partial<Record<GroupKind, MeaningCategory>> = {
  main_power: "wish",
  secondary_power: "strength",
  tertiary_power: "balance",
};

// The site's one shared gemstone price list — same number for this
// gemstone's meaning choice across every custom ring, not set per-ring like
// an ordinary choice's priceDelta. Keyed by Meaning.key (not array
// position) so it stays correct even if MEANINGS_BY_CATEGORY's order ever
// changes. Applied to every ring via the admin's "ปรับราคาพลอยตามตารางล่าสุด"
// button (CustomRingsAdmin.tsx) hitting
// POST /api/admin/custom-rings/apply-gem-prices — update this table and
// re-run that button to push a new price sheet everywhere.
export const MEANING_PRICE: Record<string, number> = {
  CAREER: 3100,
  WEALTH: 1000,
  RELATIONSHIP: 850,
  HEALTH: 300,
  ACHIEVEMENT: 3500,
  LEARNING: 450,
  CONFIDENT: 450,
  FOCUSED: 250,
  DETERMINED: 450,
  BRAVE: 450,
  EXPRESSIVE: 250,
  ENDURING: 350,
  PEACE: 250,
  JOY: 250,
  INDEPENDENT: 250,
  MOTIVATED: 250,
  ENERGETIC: 700,
  PRESENT: 300,
};

// True when the choice at this position within a power group is the one
// "meaning" whose gemstone is literally Diamond (currently just
// ACHIEVEMENT) — the one case where the customer gets a diamond-shape
// sub-picker, and where the admin can set a per-shape overlay position.
export function isDiamondMeaningChoice(kind: GroupKind, index: number): boolean {
  const category = POWER_KIND_TO_MEANING_CATEGORY[kind];
  if (!category) return false;
  return MEANINGS_BY_CATEGORY[category][index]?.gemstone === "Diamond";
}

export const CATEGORY_LABEL: Record<MeaningCategory, string> = {
  wish: "YOUR WISH",
  strength: "YOUR STRENGTH",
  balance: "YOUR BALANCE",
};

export interface MeaningSelection {
  wish?: string;
  strength?: string;
  balance?: string;
}

export interface MeaningSummary {
  generatedSummary: string;
  selectedMeanings: { category: string; key: string; labelTh: string; labelEn: string }[];
  selectedGemstones: string[];
}

function findMeaning(category: MeaningCategory, key: string | undefined): Meaning | undefined {
  if (!key) return undefined;
  return MEANINGS_BY_CATEGORY[category].find((m) => m.key === key);
}

// Turns a connector like "ด้วยความมั่นใจในตัวเอง" into the bare phrase
// "ความมั่นใจในตัวเอง" — used only for the Strength+Balance-only case, so
// that pairing doesn't need its own hand-written phrase per meaning.
function bareConnector(connector: string): string {
  return connector.replace(/^(ด้วย|พร้อม|โดย|และ)/, "").trim();
}

export function buildMeaningSummary(selection: MeaningSelection): MeaningSummary | null {
  const wish = findMeaning("wish", selection.wish);
  const strength = findMeaning("strength", selection.strength);
  const balance = findMeaning("balance", selection.balance);
  const picked = [wish, strength, balance].filter((m): m is Meaning => Boolean(m));

  if (picked.length === 0) return null;

  let generatedSummary: string;
  if (picked.length === 1) {
    generatedSummary = picked[0].standalone;
  } else if (wish && strength && balance) {
    generatedSummary = `${wish.sentence} ${strength.connector} ${balance.connector}`;
  } else if (wish && strength) {
    generatedSummary = `${wish.sentence} ${strength.connector}`;
  } else if (wish && balance) {
    generatedSummary = `${wish.sentence} ${balance.connector}`;
  } else {
    // strength + balance, no wish
    generatedSummary = `อยากมี${bareConnector(strength!.connector!)} พร้อมกับ${bareConnector(balance!.connector!)}`;
  }

  return {
    generatedSummary,
    selectedMeanings: picked.map((m) => ({
      category: CATEGORY_LABEL[m.category],
      key: m.key,
      labelTh: m.labelTh,
      labelEn: m.labelEn,
    })),
    selectedGemstones: picked.map((m) => m.gemstone),
  };
}
