"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DIAMOND_SHAPE_LABELS } from "@/lib/ringShapes";
import type { CustomRingChoice, CustomRingDetail, CustomRingGroup, StoneKind } from "@/lib/customRings";
import {
  MEANINGS_BY_CATEGORY,
  buildMeaningSummary,
  DIAMOND_SHAPE_IMAGES,
  type MeaningCategory,
  type MeaningSelection,
} from "@/lib/gemstoneMeanings";
import type { GroupKind } from "@/lib/customRings";
import type { BlessingCeremonyConfig } from "@/lib/blessing-ceremony-config";
import { presalePrice } from "@/lib/custom-rings-presale-config";

// Only shapes with real photography uploaded (DIAMOND_SHAPE_IMAGES) can be offered.
const DIAMOND_SHAPE_OPTIONS = Object.keys(DIAMOND_SHAPE_IMAGES);

// The ring's own "power" groups double as the meaning picker — main_power is
// YOUR WISH, secondary_power is YOUR STRENGTH, tertiary_power is YOUR
// BALANCE — so there's one selection to make per stone, not a separate pick.
const POWER_KIND_TO_MEANING_CATEGORY: Partial<Record<GroupKind, MeaningCategory>> = {
  main_power: "wish",
  secondary_power: "strength",
  tertiary_power: "balance",
};

const THB = (n: number) =>
  new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", maximumFractionDigits: 0 }).format(n);

// Funnel tracking (see lib/custom-rings-tracking.ts) — fire-and-forget, never
// blocks the UI it's attached to.
function trackCustomRingEvent(type: "ring_view" | "summary_open" | "line_click", ringId: number) {
  fetch("/api/custom-rings/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, ringId }),
  }).catch(() => {});
}

export interface CustomRingSessionPayload {
  ringId: number;
  durationSeconds: number;
  groupsInteracted: number;
  groupsTotal: number;
  selectedWish: boolean;
  selectedStrength: boolean;
  selectedBalance: boolean;
  reachedSummary: boolean;
  clickedLine: boolean;
}

// One row per visit, sent when the customer leaves (pagehide/tab-hidden/
// unmount) rather than as they go — answers "what did they actually DO"
// (picked a WISH/STRENGTH/BALANCE stone? how many of the ring's groups did
// they touch at all?) and "how long did they spend", which a simple
// view/click funnel can't. Uses sendBeacon so the request still goes out
// even as the page is unloading (fetch can get cancelled mid-navigation).
function trackCustomRingSession(payload: CustomRingSessionPayload) {
  const body = JSON.stringify(payload);
  if (typeof navigator !== "undefined" && navigator.sendBeacon) {
    navigator.sendBeacon("/api/custom-rings/track-session", new Blob([body], { type: "application/json" }));
  } else {
    fetch("/api/custom-rings/track-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  }
}

// Engraving ("text_input" groups) isn't admin-priced per choice — a
// text_input group always has an empty choices array, so there's nowhere in
// the admin UI to set a priceDelta for it. The fee is a flat, global add-on
// instead, charged once per text_input group the customer actually typed
// something into (trimmed non-empty), on top of ring.basePrice + choice
// priceDeltas in totalPrice below.
const ENGRAVING_MAX_LENGTH = 10;
const ENGRAVING_FEE = 500;

// Flat, global add-on (not admin-priced per ring, same reasoning as
// ENGRAVING_FEE above) for a customer who doesn't know their ring size —
// the shop ships them a sizer kit instead, after the order's confirmed.
const RING_SIZER_KIT_FEE = 100;

// blessingDob comes straight out of <input type="date"> as "YYYY-MM-DD" —
// shown to the admin in a readable Thai date instead of that raw ISO string.
function formatBlessingDob(dob: string): string {
  if (!dob) return "-";
  const d = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dob;
  return new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "long", year: "numeric" }).format(d);
}

const STONE_KIND_LABEL: Record<StoneKind, string> = { diamond: "เพชร", gem: "พลอย" };

function isMeaningGroup(group: CustomRingGroup) {
  return POWER_KIND_TO_MEANING_CATEGORY[group.kind] !== undefined;
}

// Meaning groups match choices to a Meaning by POSITION (1st choice = 1st
// meaning in that category, etc.), not by the choice's typed label — the
// admin can freely rename a choice's Thai text from the admin panel (e.g.
// "ความสัมพันธ์" -> "ความรัก") without breaking the gemstone-name display or
// the generated summary sentence, as long as the 6 choices stay in the same
// order as lib/gemstoneMeanings.ts. Reordering/adding/removing choices will
// throw the mapping off.
function meaningForChoice(group: CustomRingGroup, choice: CustomRingChoice) {
  const category = POWER_KIND_TO_MEANING_CATEGORY[group.kind];
  if (!category) return undefined;
  const index = group.choices.findIndex((c) => c.id === choice.id);
  return MEANINGS_BY_CATEGORY[category][index];
}

// Diamond choices in a plain (non-meaning) Main Power group are shape
// variants — show the shape name (Pear/Emerald/…) instead of whatever
// internal label the admin typed. Meaning groups skip this: the admin's
// typed label is always what customers see there, and shape-picking is
// handled separately by the dedicated diamond-shape sub-picker.
function choiceLabel(group: CustomRingGroup, choice: CustomRingChoice) {
  if (!isMeaningGroup(group) && group.kind === "main_power" && choice.stoneKind === "diamond" && choice.shape) {
    return DIAMOND_SHAPE_LABELS[choice.shape] ?? choice.label;
  }
  return choice.label;
}

// Zooms in on (and re-centers) a swatch photo whose subject sits small in a
// mostly-empty frame — admin-tunable per choice, display-only.
function swatchTransform(choice: CustomRingChoice) {
  const zoom = choice.swatchZoom || 1;
  const x = choice.swatchOffsetX || 0;
  const y = choice.swatchOffsetY || 0;
  const rotation = choice.swatchRotation || 0;
  return `translate(${x}%, ${y}%) rotate(${rotation}deg) scale(${zoom})`;
}

// The "selected: X" indicator next to a meaning group's title has little
// room — the full meaning phrase (e.g. "ความก้าวหน้าในงาน") wraps and runs
// off the edge there, so show the shorter gemstone name instead.
function selectedIndicatorLabel(group: CustomRingGroup, choice: CustomRingChoice) {
  const meaning = meaningForChoice(group, choice);
  return meaning ? meaning.gemstone : choiceLabel(group, choice);
}

const THAI_CHARS = /[฀-๿]/;
const LABEL_SEPARATOR = /\s[-—–]\s/;

// Wide letter-spacing looks right on the English part of a group label
// ("YOUR WISH") but wraps Thai text ("สิ่งที่อยากให้เกิดขึ้น") onto an
// extra line — split at the dash (-, – or —) so only the English side gets it.
function GroupLabelText({ label }: { label: string }) {
  const match = label.match(LABEL_SEPARATOR);
  if (match?.index !== undefined) {
    const eng = label.slice(0, match.index);
    const rest = label.slice(match.index);
    return (
      <>
        <span className="tracking-[0.25em] uppercase">{eng}</span>
        {rest}
      </>
    );
  }
  if (THAI_CHARS.test(label)) return <>{label}</>;
  return <span className="tracking-[0.25em] uppercase">{label}</span>;
}

function GroupSection({
  group,
  selectedId,
  onToggle,
  stoneKind,
  onStoneKindChange,
  textValue,
  onTextChange,
  onlyWhiteGold,
  wantsSizerKit,
  onToggleSizerKit,
}: {
  group: CustomRingGroup;
  selectedId: number | undefined;
  onToggle: (choiceId: number) => void;
  stoneKind?: StoneKind;
  onStoneKindChange?: (k: StoneKind) => void;
  textValue?: string;
  onTextChange?: (v: string) => void;
  // True when the ring's currently-selected metal can't reliably hold
  // other color plating (e.g. Silver) — in any group that has a choice
  // admin-flagged isWhiteGoldOption, every other choice in that group is
  // hidden. A group with no such flagged choice is untouched (it isn't a
  // "ring color" style group at all).
  onlyWhiteGold?: boolean;
  // Rendered right under whichever "dropdown"-kind group this ring has
  // (in practice always the ring-size picker) rather than as its own fixed
  // section, so it shows up exactly where a customer is already looking
  // when they realize they don't know their size.
  wantsSizerKit?: boolean;
  onToggleSizerKit?: (checked: boolean) => void;
}) {
  // The diamond/gem toggle only makes sense for a plain "pick your stone"
  // group — a meaning group always shows all 6 meanings together regardless
  // of which ones happen to be flagged diamond vs gem internally.
  const isMainPower = group.kind === "main_power" && !isMeaningGroup(group);
  const availableKinds = useMemo(
    () => (isMainPower ? Array.from(new Set(group.choices.map((c) => c.stoneKind).filter((k): k is StoneKind => Boolean(k)))) : []),
    [isMainPower, group.choices]
  );
  let visibleChoices = isMainPower && stoneKind ? group.choices.filter((c) => c.stoneKind === stoneKind) : group.choices;
  if (onlyWhiteGold && group.choices.some((c) => c.isWhiteGoldOption)) {
    visibleChoices = visibleChoices.filter((c) => c.isWhiteGoldOption);
  }
  const selectedChoice = group.choices.find((c) => c.id === selectedId);
  const allHaveImages = visibleChoices.length > 0 && visibleChoices.every((c) => c.swatchImage);

  if (group.kind === "text_input") {
    return (
      <div className="py-5" style={{ borderBottom: "1px solid var(--border)" }}>
        <div className="flex items-baseline justify-between gap-3 mb-3">
          <p className="text-xs font-sans" style={{ color: "var(--muted)" }}><GroupLabelText label={group.label} /></p>
          <p className="text-xs font-sans text-right" style={{ color: "var(--charcoal)" }}>{textValue?.trim() ? textValue : "None"}</p>
        </div>
        <input
          type="text"
          value={textValue ?? ""}
          onChange={(e) => onTextChange?.(e.target.value)}
          placeholder={group.placeholder || "พิมพ์ข้อความที่ต้องการ"}
          maxLength={ENGRAVING_MAX_LENGTH}
          className="w-full px-3 py-2.5 text-sm font-sans outline-none"
          style={{ border: "1px solid var(--border)", color: "var(--charcoal)", backgroundColor: "white" }}
        />
        <div className="flex items-center justify-between mt-1">
          <p className="text-xs font-sans" style={{ color: "var(--muted)" }}>{(textValue ?? "").length}/{ENGRAVING_MAX_LENGTH}</p>
          {textValue?.trim() && (
            <p className="text-xs font-sans" style={{ color: "var(--gold)" }}>+{THB(ENGRAVING_FEE)} ค่าแกะอักษร</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="py-5" style={{ borderBottom: "1px solid var(--border)" }}>
      <div className="mb-3">
        <p className="text-xs font-sans" style={{ color: "var(--muted)" }}><GroupLabelText label={group.label} /></p>
        {selectedChoice && (
          <p className="text-sm font-sans font-semibold mt-1" style={{ color: "#344EAD" }}>
            เลือกแล้ว: {selectedIndicatorLabel(group, selectedChoice)}
          </p>
        )}
      </div>

      {isMainPower && availableKinds.length > 1 && (
        <div className="flex gap-2 mb-3">
          {availableKinds.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => onStoneKindChange?.(k)}
              className="flex-1 py-2 text-xs tracking-wider uppercase font-sans transition-colors"
              style={{
                border: stoneKind === k ? "1.5px solid var(--charcoal)" : "1px solid var(--border)",
                color: "var(--charcoal)",
                backgroundColor: "white",
              }}
            >
              {STONE_KIND_LABEL[k]}
            </button>
          ))}
        </div>
      )}

      {group.kind === "dropdown" ? (
        <>
          <select
            value={selectedId ?? ""}
            onChange={(e) => onToggle(Number(e.target.value))}
            className="w-full px-3 py-2.5 text-sm font-sans outline-none"
            style={{ border: "1px solid var(--border)", color: "var(--charcoal)", backgroundColor: "white" }}
          >
            {visibleChoices.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
          <div className="mt-3">
            <label className="flex items-start gap-2 text-xs font-sans cursor-pointer" style={{ color: "var(--charcoal)" }}>
              <input
                type="checkbox"
                checked={Boolean(wantsSizerKit)}
                onChange={(e) => onToggleSizerKit?.(e.target.checked)}
                className="mt-0.5"
              />
              <span>ไม่ทราบไซส์ ขอชุดวัดไซส์จากทางร้าน (+{THB(RING_SIZER_KIT_FEE)})</span>
            </label>
            {wantsSizerKit && (
              <p className="text-xs font-sans mt-1.5 ml-6" style={{ color: "var(--muted)" }}>
                จัดส่งหลังยืนยันออเดอร์ค่ะ
              </p>
            )}
          </div>
        </>
      ) : allHaveImages ? (
        <div className="flex flex-wrap gap-x-4 gap-y-3">
          {visibleChoices.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onToggle(c.id)}
              title={choiceLabel(group, c)}
              className="flex flex-col items-center gap-1.5"
              style={{ width: 72 }}
            >
              <span
                className="rounded-full overflow-hidden flex-shrink-0 transition-shadow"
                style={{
                  width: 44,
                  height: 44,
                  border: selectedId === c.id ? "2px solid #344EAD" : "1px solid var(--border)",
                  backgroundColor: "var(--img-bg)",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={c.swatchImage}
                  alt={choiceLabel(group, c)}
                  className="w-full h-full object-cover"
                  style={{ transform: swatchTransform(c) }}
                />
              </span>
              <span
                className="text-[10px] font-sans text-center leading-tight"
                style={{ color: selectedId === c.id ? "#344EAD" : "var(--muted)" }}
              >
                {choiceLabel(group, c)}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {visibleChoices.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onToggle(c.id)}
              title={choiceLabel(group, c)}
              className="px-3 py-2.5 text-xs font-sans text-center transition-colors"
              style={{
                border: selectedId === c.id ? "1.5px solid var(--charcoal)" : "1px solid var(--border)",
                color: "var(--charcoal)",
                backgroundColor: "white",
              }}
            >
              {choiceLabel(group, c)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CustomRingConfigurator({
  ring,
  blessingConfig,
  presalePercent = null,
  skipTracking = false,
}: {
  ring: CustomRingDetail;
  blessingConfig?: BlessingCeremonyConfig;
  // Resolved server-side (isPresaleLive() already checked) — null means no
  // presale running right now, so this component never needs the full
  // config or to re-check dates itself.
  presalePercent?: number | null;
  // Server-computed (isAdminToken) so an admin checking their own ring
  // doesn't inflate the view/funnel counts they're about to read.
  skipTracking?: boolean;
}) {
  useEffect(() => {
    if (!skipTracking) trackCustomRingEvent("ring_view", ring.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Session-journey tracking (see trackCustomRingSession above) — these are
  // refs, not state, since none of them should ever trigger a re-render;
  // they just accumulate until the customer leaves.
  const sessionStartRef = useRef<number>(Date.now());
  const interactedGroupsRef = useRef<Set<number>>(new Set());
  const reachedSummaryRef = useRef(false);
  const clickedLineRef = useRef(false);
  const sessionSentRef = useRef(false);
  // Holds the latest "send the session" closure — updated every render (see
  // the effect below) so the mount-only listeners always read current
  // selections/groups instead of their stale first-render values.
  const sendSessionRef = useRef<() => void>(() => {});

  const [selections, setSelections] = useState<Record<number, number | undefined>>(() => {
    const initial: Record<number, number | undefined> = {};
    for (const g of ring.groups) {
      if (g.kind === "main_power" && !isMeaningGroup(g)) {
        // Default Main Power to diamond when the group offers one, regardless of choice order.
        const preferred = g.choices.some((c) => c.stoneKind === "diamond") ? "diamond" : "gem";
        const match = g.choices.find((c) => c.stoneKind === preferred);
        initial[g.id] = match?.id ?? g.choices[0]?.id;
      } else if (isMeaningGroup(g)) {
        // WISH/STRENGTH/BALANCE start with nothing picked — customers
        // aren't required to fill all 3; "None" is just one of the choices.
      } else if (g.choices[0]) {
        initial[g.id] = g.choices[0].id;
      }
    }
    // Each group defaults independently to its own first choice, so if the
    // default metal (also just whatever's first) can't reliably hold other
    // color plating, bump every "ring color" style group's default to its
    // White Gold option too — same correction toggleChoice applies on every
    // later click, just run once up front so the initial render doesn't
    // show a colour the metal couldn't actually wear.
    for (const metalGroup of ring.groups) {
      if (metalGroup.kind !== "metal") continue;
      const metalChoice = metalGroup.choices.find((c) => c.id === initial[metalGroup.id]);
      if (!metalChoice?.onlyWhiteGold) continue;
      for (const g of ring.groups) {
        if (g.id === metalGroup.id) continue;
        const whiteChoice = g.choices.find((c) => c.isWhiteGoldOption);
        if (whiteChoice) initial[g.id] = whiteChoice.id;
      }
    }
    return initial;
  });
  const [powerStoneKind, setPowerStoneKind] = useState<Record<number, StoneKind>>(() => {
    const initial: Record<number, StoneKind> = {};
    for (const g of ring.groups) {
      if (g.kind === "main_power") {
        const hasDiamond = g.choices.some((c) => c.stoneKind === "diamond");
        const hasGem = g.choices.some((c) => c.stoneKind === "gem");
        if (hasDiamond) initial[g.id] = "diamond";
        else if (hasGem) initial[g.id] = "gem";
      }
    }
    return initial;
  });
  const [textValues, setTextValues] = useState<Record<number, string>>({});
  const [diamondShapes, setDiamondShapes] = useState<Record<number, string>>({});
  // Site-wide "พิธีเสริมสิริมงคล" add-on (see lib/blessing-ceremony-config.ts)
  // — independent of the ring's own groups, so its own state instead of
  // living in textValues/selections.
  const [wantsBlessing, setWantsBlessing] = useState(false);
  const [blessingName, setBlessingName] = useState("");
  const [blessingSurname, setBlessingSurname] = useState("");
  const [blessingDob, setBlessingDob] = useState("");
  const [blessingBirthTime, setBlessingBirthTime] = useState("");
  const [blessingError, setBlessingError] = useState("");
  const [realPhotoIndex, setRealPhotoIndex] = useState<number | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  // Site-wide add-on (see RING_SIZER_KIT_FEE above) — independent of any
  // specific ring's own groups, same reasoning as wantsBlessing.
  const [wantsSizerKit, setWantsSizerKit] = useState(false);

  const groups = ring.groups;

  // Read the meaning selection straight off whichever choice is picked in
  // each power group (matched by position — see meaningForChoice) — no
  // separate state needed.
  const meaningSelection = useMemo(() => {
    const sel: MeaningSelection = {};
    for (const g of groups) {
      const category = POWER_KIND_TO_MEANING_CATEGORY[g.kind];
      if (!category) continue;
      const choice = g.choices.find((c) => c.id === selections[g.id]);
      const meaning = choice && meaningForChoice(g, choice);
      if (meaning) sel[category] = meaning.key;
    }
    return sel;
  }, [groups, selections]);
  const meaningSummary = useMemo(() => buildMeaningSummary(meaningSelection), [meaningSelection]);

  // Keep the "send the session" closure current every render, so the
  // mount-only listeners below (registered once) always read this render's
  // selections/groups/meaningSelection instead of the first render's.
  useEffect(() => {
    sendSessionRef.current = () => {
      if (skipTracking || sessionSentRef.current) return;
      sessionSentRef.current = true;
      trackCustomRingSession({
        ringId: ring.id,
        durationSeconds: Math.max(0, Math.round((Date.now() - sessionStartRef.current) / 1000)),
        groupsInteracted: interactedGroupsRef.current.size,
        groupsTotal: groups.length,
        selectedWish: meaningSelection.wish !== undefined,
        selectedStrength: meaningSelection.strength !== undefined,
        selectedBalance: meaningSelection.balance !== undefined,
        reachedSummary: reachedSummaryRef.current,
        clickedLine: clickedLineRef.current,
      });
    };
  });

  // Registered once on mount — fires the current sendSessionRef closure
  // when the customer leaves, however that happens: full page unload
  // (pagehide), switching away/closing the tab (visibilitychange), or
  // navigating to another page within the app (this effect's own cleanup,
  // which runs on unmount).
  useEffect(() => {
    function handlePageHide() {
      sendSessionRef.current();
    }
    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") sendSessionRef.current();
    }
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      sendSessionRef.current();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Whether the currently-selected choice in a group is a meaning whose
  // gemstone is literally "Diamond" — that's the one case where the
  // customer also gets to pick which diamond shape they want.
  function isDiamondMeaning(g: CustomRingGroup): boolean {
    const choice = g.choices.find((c) => c.id === selections[g.id]);
    const meaning = choice && meaningForChoice(g, choice);
    return meaning?.gemstone === "Diamond";
  }

  const selectedChoices = useMemo(
    () =>
      groups
        .filter((g) => g.kind !== "text_input")
        .map((g) => {
          const choice = g.choices.find((c) => c.id === selections[g.id]);
          if (!choice) return undefined;
          if (isDiamondMeaning(g)) {
            const shape = diamondShapes[g.id] ?? "round";
            const images = DIAMOND_SHAPE_IMAGES[shape];
            if (images) {
              // Shapes have different natural silhouettes (e.g. marquise is
              // long/thin, round is compact) — a per-shape position/size
              // override (admin-tunable) takes precedence over the choice's
              // own default overlay fields, so each shape can sit right on
              // the ring regardless of what the default was tuned for.
              const override = choice.diamondShapeOverlays?.[shape];
              return {
                ...choice,
                swatchImage: images.swatchImage,
                overlayImage: images.overlayImage,
                ...(override
                  ? {
                      overlayX: override.x,
                      overlayY: override.y,
                      overlayWidth: override.width,
                      overlayRotation: override.rotation,
                    }
                  : {}),
              };
            }
          }
          return choice;
        })
        .filter((c): c is CustomRingChoice => Boolean(c)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups, selections, diamondShapes]
  );

  // Flat label/value list for the order-summary popup — one row per group
  // the customer actually made a choice in. Meaning groups show the
  // gemstone name (plus diamond shape, if that's the gem) instead of the
  // raw choice label, same as the sidebar's "เลือกแล้ว" indicator; a "None"
  // pick in a meaning group is skipped since it carries no meaning to report.
  const summaryRows = useMemo(() => {
    const rows: { label: string; value: string }[] = [];
    for (const g of groups) {
      if (g.kind === "text_input") {
        const v = textValues[g.id]?.trim();
        if (v) rows.push({ label: g.label, value: `${v} (+${THB(ENGRAVING_FEE)})` });
        continue;
      }
      const choice = g.choices.find((c) => c.id === selections[g.id]);
      if (!choice) continue;
      if (isMeaningGroup(g)) {
        const meaning = meaningForChoice(g, choice);
        if (!meaning) continue;
        let value = meaning.gemstone;
        if (isDiamondMeaning(g)) {
          const shape = diamondShapes[g.id] ?? "round";
          value += ` ทรง${DIAMOND_SHAPE_LABELS[shape] ?? shape}`;
        }
        rows.push({ label: g.label, value });
      } else {
        rows.push({ label: g.label, value: choiceLabel(g, choice) });
      }
    }
    if (wantsBlessing) {
      rows.push({ label: "พิธีเสริมสิริมงคล", value: "ต้องการ" });
      rows.push({ label: "ชื่อ-นามสกุล (ปลุกเสก)", value: `${blessingName.trim()} ${blessingSurname.trim()}`.trim() || "-" });
      rows.push({ label: "วันเกิด", value: formatBlessingDob(blessingDob) });
      rows.push({ label: "เวลาเกิด", value: blessingBirthTime.trim() || "-" });
    }
    if (wantsSizerKit) {
      rows.push({ label: "ชุดวัดไซส์", value: `ไม่ทราบไซส์ ขอชุดวัดไซส์ (+${THB(RING_SIZER_KIT_FEE)})` });
    }
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, selections, textValues, diamondShapes, wantsBlessing, blessingName, blessingSurname, blessingDob, blessingBirthTime, wantsSizerKit]);

  // Switching diamond shape swaps the SAME overlay <img> element's `src`
  // (same choice id, so React keeps the element) — the new position/size
  // style applies instantly, but the browser still has to fetch the new
  // image bytes, so for a moment it paints the OLD (still-loaded) image
  // stretched into the NEW shape's box: a visible flash of a mismatched
  // gem. Preloading every shape's images as soon as the ring could show
  // this picker means they're already in the browser cache by the time
  // the customer clicks a shape, so the swap is instant.
  const needsDiamondShapePreload = groups.some(isMeaningGroup);
  const diamondShapePreloadUrls = useMemo(() => {
    if (!needsDiamondShapePreload) return [];
    const urls = new Set<string>();
    for (const images of Object.values(DIAMOND_SHAPE_IMAGES)) {
      urls.add(images.swatchImage);
      urls.add(images.overlayImage);
    }
    return Array.from(urls);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsDiamondShapePreload]);

  // Some metals (9K/14K/18K gold) cost more gold per step above size 55,
  // while others (e.g. Silver) don't scale with size at all — rather than
  // hand-setting a priceDelta on every single size choice per metal, the
  // selected "metal" group's choice carries a baht-per-step rate, applied
  // against whichever numeric size is picked in any "dropdown" group.
  const metalChoice = useMemo(() => {
    for (const group of groups) {
      if (group.kind !== "metal") continue;
      const choice = group.choices.find((c) => c.id === selections[group.id]);
      if (choice) return choice;
    }
    return undefined;
  }, [groups, selections]);

  const sizeSurcharge = useMemo(() => {
    if (!metalChoice?.sizeSurchargePerStep) return 0;
    let surcharge = 0;
    for (const group of groups) {
      if (group.kind !== "dropdown") continue;
      const choice = group.choices.find((c) => c.id === selections[group.id]);
      if (!choice) continue;
      const sizeNum = parseInt(choice.label, 10);
      if (!Number.isFinite(sizeNum) || sizeNum < 56) continue;
      surcharge += (sizeNum - 55) * metalChoice.sizeSurchargePerStep;
    }
    return surcharge;
  }, [groups, selections, metalChoice]);

  const engravingFee = useMemo(() => {
    let fee = 0;
    for (const g of groups) {
      if (g.kind === "text_input" && textValues[g.id]?.trim()) fee += ENGRAVING_FEE;
    }
    return fee;
  }, [groups, textValues]);

  const totalPrice =
    ring.basePrice +
    selectedChoices.reduce((sum, c) => sum + c.priceDelta, 0) +
    sizeSurcharge +
    engravingFee +
    (wantsSizerKit ? RING_SIZER_KIT_FEE : 0);

  // Pre-sale discounts the whole configured total (base + every
  // customization), not just ring.basePrice — "5% off this ring, however
  // you build it" is the simplest promise to make good on.
  const displayPrice = presalePercent !== null ? presalePrice(totalPrice, presalePercent) : totalPrice;

  // A choice can replace the whole ring photo (e.g. a different base ring
  // design) instead of just layering a gem on top — last selected group
  // with an override wins.
  const baseImageChoice = useMemo(
    () => [...selectedChoices].reverse().find((c) => c.baseImageOverride),
    [selectedChoices]
  );
  const effectiveBaseImage = baseImageChoice?.baseImageOverride || ring.baseImage;

  // baseImageOverride photos come from separate shoots and often frame the
  // ring differently — this admin-tuned pan/zoom (set in the admin's "จัด
  // ตำแหน่งรูปแหวน" tool) keeps the ring visually in place when switching
  // between them, so any gem overlay positions stay aligned.
  const baseImageTransform = useMemo(() => {
    if (!baseImageChoice) return undefined;
    const zoom = baseImageChoice.baseImageZoom || 1;
    const x = baseImageChoice.baseImageOffsetX || 0;
    const y = baseImageChoice.baseImageOffsetY || 0;
    if (zoom === 1 && x === 0 && y === 0) return undefined;
    return `translate(${x}%, ${y}%) scale(${zoom})`;
  }, [baseImageChoice]);

  // Metal color is a CSS tint layered on top of whichever base photo is
  // showing, not a separate photo per color — only color choices ever set
  // colorFilter, so finding any selected one is enough regardless of which
  // group it came from.
  const effectiveColorFilter = useMemo(
    () => selectedChoices.find((c) => c.colorFilter)?.colorFilter || undefined,
    [selectedChoices]
  );

  function toggleChoice(groupId: number, choiceId: number) {
    interactedGroupsRef.current.add(groupId);
    setSelections((prev) => {
      const next = prev[groupId] === choiceId ? { ...prev, [groupId]: undefined } : { ...prev, [groupId]: choiceId };
      // Switching to a metal that can't reliably hold other color plating
      // (e.g. Silver — Rose/Yellow Gold wear off it quickly) bumps any
      // already-selected non-White-Gold choice back to the admin-flagged
      // isWhiteGoldOption choice in whichever group holds it, matching
      // what GroupSection now hides from that group's choices.
      const group = groups.find((g) => g.id === groupId);
      const chosen = group?.choices.find((c) => c.id === choiceId);
      if (group?.kind === "metal" && next[groupId] === choiceId && chosen?.onlyWhiteGold) {
        for (const g of groups) {
          if (g.id === groupId) continue;
          const whiteChoice = g.choices.find((c) => c.isWhiteGoldOption);
          if (!whiteChoice) continue;
          const current = g.choices.find((c) => c.id === next[g.id]);
          if (current && !current.isWhiteGoldOption) {
            next[g.id] = whiteChoice.id;
          }
        }
      }
      return next;
    });
  }

  function changeStoneKind(groupId: number, kind: StoneKind) {
    interactedGroupsRef.current.add(groupId);
    setPowerStoneKind((prev) => ({ ...prev, [groupId]: kind }));
    const group = groups.find((g) => g.id === groupId);
    const first = group?.choices.find((c) => c.stoneKind === kind);
    setSelections((prev) => ({ ...prev, [groupId]: first?.id }));
  }

  // The LINE summary is the only place this data goes (no real order
  // system), so it has to be complete before the customer gets there —
  // block opening the popup rather than send the admin a half-filled
  // blessing request.
  function handleOpenSummary() {
    if (wantsBlessing) {
      if (!blessingName.trim() || !blessingSurname.trim() || !blessingDob || !blessingBirthTime.trim()) {
        setBlessingError("กรุณากรอกชื่อ นามสกุล วันเกิด และเวลาเกิดให้ครบ สำหรับพิธีเสริมสิริมงคล");
        return;
      }
    }
    setBlessingError("");
    reachedSummaryRef.current = true;
    if (!skipTracking) trackCustomRingEvent("summary_open", ring.id);
    setSummaryOpen(true);
  }

  // Esc closes the lightbox; left/right browse between real photos without
  // needing to close and reopen it.
  useEffect(() => {
    if (realPhotoIndex === null) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setRealPhotoIndex(null);
      else if (e.key === "ArrowRight") setRealPhotoIndex((i) => (i === null ? i : (i + 1) % ring.realPhotos.length));
      else if (e.key === "ArrowLeft") setRealPhotoIndex((i) => (i === null ? i : (i - 1 + ring.realPhotos.length) % ring.realPhotos.length));
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [realPhotoIndex, ring.realPhotos.length]);

  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--ivory)" }}>
      {diamondShapePreloadUrls.length > 0 && (
        <div aria-hidden style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
          {diamondShapePreloadUrls.map((url) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={url} src={url} alt="" />
          ))}
        </div>
      )}
      {/* Minimal header */}
      <div className="text-center py-6" style={{ borderBottom: "1px solid var(--border)", backgroundColor: "white" }}>
        <Link href="/" className="inline-block">
          <h1 className="text-2xl tracking-[0.2em]" style={{ color: "var(--charcoal)" }}>SUPATIDA</h1>
          <p className="text-xs tracking-[0.3em] uppercase mt-1 font-sans" style={{ color: "var(--muted)" }}>
            Lab Grown Diamond Jewelry
          </p>
        </Link>
      </div>

      <div className="lg:grid lg:grid-cols-[380px_1fr] lg:items-start">
        {/* Sidebar — all options shown at once */}
        <aside className="px-6 py-8 lg:px-10 lg:py-10" style={{ borderBottom: "1px solid var(--border)" }}>
          <div className="flex items-baseline justify-between mb-1">
            <h2 className="text-xl tracking-wide" style={{ color: "var(--charcoal)" }}>{ring.name}</h2>
          </div>
          <div className="mb-4">
            {presalePercent !== null ? (
              <p className="flex items-baseline gap-2">
                <span className="text-sm font-sans" style={{ color: "var(--muted)", textDecoration: "line-through" }}>{THB(totalPrice)}</span>
                <span className="text-lg font-sans font-light" style={{ color: "#C0392B" }}>{THB(displayPrice)}</span>
                <span className="text-xs font-sans" style={{ color: "#C0392B" }}>พรีเซล -{presalePercent}%</span>
              </p>
            ) : (
              <p className="text-lg font-sans font-light" style={{ color: "var(--gold)" }}>{THB(totalPrice)}</p>
            )}
            {sizeSurcharge > 0 && (
              <p className="text-xs font-sans" style={{ color: "var(--muted)" }}>
                (รวมค่าทองตามไซส์ +{THB(sizeSurcharge)})
              </p>
            )}
          </div>

          {ring.description && (
            <p className="text-sm font-sans mb-4" style={{ color: "var(--muted)" }}>{ring.description}</p>
          )}

          <div>
            {groups.map((g) => (
              <div key={g.id}>
                <GroupSection
                  group={g}
                  selectedId={selections[g.id]}
                  onToggle={(choiceId) => toggleChoice(g.id, choiceId)}
                  stoneKind={powerStoneKind[g.id]}
                  onStoneKindChange={(k) => changeStoneKind(g.id, k)}
                  textValue={textValues[g.id]}
                  onTextChange={(v) => { interactedGroupsRef.current.add(g.id); setTextValues((prev) => ({ ...prev, [g.id]: v })); }}
                  onlyWhiteGold={Boolean(metalChoice?.onlyWhiteGold)}
                  wantsSizerKit={wantsSizerKit}
                  onToggleSizerKit={setWantsSizerKit}
                />
                {isDiamondMeaning(g) && (
                  <div className="pb-5">
                    <p className="text-xs font-sans mb-2" style={{ color: "var(--muted)" }}>เลือกทรงเพชร</p>
                    <div className="flex flex-wrap gap-x-5 gap-y-3">
                      {DIAMOND_SHAPE_OPTIONS.map((shape) => {
                        const selected = (diamondShapes[g.id] ?? "round") === shape;
                        return (
                          <button
                            key={shape}
                            type="button"
                            onClick={() => { interactedGroupsRef.current.add(g.id); setDiamondShapes((prev) => ({ ...prev, [g.id]: shape })); }}
                            title={DIAMOND_SHAPE_LABELS[shape]}
                            className="flex flex-col items-center gap-1.5"
                            style={{ width: 56 }}
                          >
                            <span
                              className="rounded-full overflow-hidden flex-shrink-0"
                              style={{
                                width: 40,
                                height: 40,
                                border: selected ? "2px solid #344EAD" : "1px solid var(--border)",
                                backgroundColor: "var(--img-bg)",
                              }}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={DIAMOND_SHAPE_IMAGES[shape].swatchImage}
                                alt={DIAMOND_SHAPE_LABELS[shape]}
                                className="w-full h-full object-cover"
                              />
                            </span>
                            <span
                              className="text-[10px] font-sans text-center leading-tight"
                              style={{ color: selected ? "#344EAD" : "var(--muted)" }}
                            >
                              {DIAMOND_SHAPE_LABELS[shape]}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {blessingConfig?.enabled && (
            <div className="py-5" style={{ borderBottom: "1px solid var(--border)" }}>
              <label className="flex items-start gap-2 text-sm font-sans cursor-pointer" style={{ color: "var(--charcoal)" }}>
                <input
                  type="checkbox"
                  checked={wantsBlessing}
                  onChange={(e) => {
                    setWantsBlessing(e.target.checked);
                    if (e.target.checked === false) setBlessingError("");
                  }}
                  className="mt-0.5"
                />
                <span>ต้องการทำพิธีเสริมสิริมงคล (ไม่มีค่าใช้จ่ายเพิ่ม)</span>
              </label>
              {blessingConfig.note && (
                <p className="text-xs font-sans mt-1.5 ml-6" style={{ color: "var(--muted)" }}>{blessingConfig.note}</p>
              )}

              {wantsBlessing && (
                <div className="mt-4 ml-6 flex flex-col gap-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-sans block mb-1" style={{ color: "var(--muted)" }}>ชื่อ</label>
                      <input
                        type="text"
                        value={blessingName}
                        onChange={(e) => setBlessingName(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-sans outline-none"
                        style={{ border: "1px solid var(--border)", color: "var(--charcoal)", backgroundColor: "white" }}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-sans block mb-1" style={{ color: "var(--muted)" }}>นามสกุล</label>
                      <input
                        type="text"
                        value={blessingSurname}
                        onChange={(e) => setBlessingSurname(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-sans outline-none"
                        style={{ border: "1px solid var(--border)", color: "var(--charcoal)", backgroundColor: "white" }}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-sans block mb-1" style={{ color: "var(--muted)" }}>วันเดือนปีเกิด</label>
                    <input
                      type="date"
                      value={blessingDob}
                      onChange={(e) => setBlessingDob(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-sans outline-none"
                      style={{ border: "1px solid var(--border)", color: "var(--charcoal)", backgroundColor: "white" }}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-sans block mb-1" style={{ color: "var(--muted)" }}>เวลาเกิด</label>
                    <input
                      type="text"
                      value={blessingBirthTime}
                      onChange={(e) => setBlessingBirthTime(e.target.value)}
                      placeholder="เช่น 14:30 น. หรือ ไม่ทราบเวลาแน่ชัด"
                      className="w-full px-3 py-2 text-sm font-sans outline-none"
                      style={{ border: "1px solid var(--border)", color: "var(--charcoal)", backgroundColor: "white" }}
                    />
                  </div>
                  {blessingError && (
                    <p className="text-xs font-sans" style={{ color: "#C0392B" }}>{blessingError}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </aside>

        {/* Image + purchase action */}
        <main className="flex flex-col items-center px-6 py-10 lg:py-16 lg:sticky lg:top-0">
          <div className="relative w-full max-w-lg mb-8" style={{ aspectRatio: "1/1", backgroundColor: "var(--img-bg)", border: "1px solid var(--border)" }}>
            {effectiveBaseImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={effectiveBaseImage}
                alt={ring.name}
                className="absolute inset-0 w-full h-full object-contain"
                style={{
                  ...(effectiveColorFilter ? { filter: effectiveColorFilter } : {}),
                  ...(baseImageTransform ? { transform: baseImageTransform } : {}),
                }}
              />
            )}
            {selectedChoices.map((c) =>
              c.overlayImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={c.id}
                  src={c.overlayImage}
                  alt=""
                  title={c.label}
                  className="absolute"
                  style={{
                    left: `${c.overlayX}%`,
                    top: `${c.overlayY}%`,
                    width: `${c.overlayWidth}%`,
                    transform: `translate(-50%, -50%) rotate(${c.overlayRotation}deg)`,
                  }}
                />
              ) : null
            )}
          </div>

          {meaningSummary && (
            <div className="w-full max-w-xs mb-6 p-4 text-center" style={{ backgroundColor: "var(--img-bg)", border: "1px solid var(--border)" }}>
              <p className="text-xs tracking-[0.2em] uppercase font-sans mb-2" style={{ color: "var(--gold)" }}>
                ความหมายที่คุณเลือก
              </p>
              <p className="text-sm font-sans leading-relaxed" style={{ color: "var(--charcoal)" }}>
                {meaningSummary.generatedSummary}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={handleOpenSummary}
            className="w-full max-w-xs text-center py-3.5 text-xs tracking-widest uppercase font-sans transition-opacity hover:opacity-80"
            style={{ border: "1px solid var(--charcoal)", color: "var(--charcoal)", backgroundColor: "white" }}
          >
            สอบถามข้อมูล / สั่งทำแหวนนี้
          </button>
          <p className="text-xs font-sans mt-3 text-center" style={{ color: "var(--muted)" }}>
            แคปหน้าจอส่ง admin ได้เลยค่ะ
          </p>
        </main>
      </div>

      {ring.realPhotos.length > 0 && (
        <div className="px-6 py-10 lg:px-10" style={{ borderTop: "1px solid var(--border)" }}>
          <p className="text-xs tracking-[0.2em] uppercase font-sans mb-4" style={{ color: "var(--charcoal)" }}>
            ภาพถ่ายจริง
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {ring.realPhotos.map((url, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setRealPhotoIndex(i)}
                aria-label={`ขยาย${ring.name} ภาพถ่ายจริง ${i + 1}`}
                className="block w-full aspect-square overflow-hidden transition-opacity hover:opacity-85"
                style={{ border: "1px solid var(--border)" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={`${ring.name} ภาพถ่ายจริง ${i + 1}`}
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {realPhotoIndex !== null && (
        <div
          onClick={() => setRealPhotoIndex(null)}
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{ zIndex: 80, backgroundColor: "rgba(20,20,19,0.85)" }}
        >
          <button
            type="button"
            onClick={() => setRealPhotoIndex(null)}
            aria-label="ปิด"
            className="fixed top-4 right-4 text-2xl leading-none px-2 py-1"
            style={{ color: "white" }}
          >
            ✕
          </button>

          {ring.realPhotos.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRealPhotoIndex((i) => (i === null ? i : (i - 1 + ring.realPhotos.length) % ring.realPhotos.length));
                }}
                aria-label="ภาพก่อนหน้า"
                className="fixed left-2 sm:left-6 top-1/2 -translate-y-1/2 text-3xl leading-none px-3 py-2"
                style={{ color: "white" }}
              >
                ‹
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRealPhotoIndex((i) => (i === null ? i : (i + 1) % ring.realPhotos.length));
                }}
                aria-label="ภาพถัดไป"
                className="fixed right-2 sm:right-6 top-1/2 -translate-y-1/2 text-3xl leading-none px-3 py-2"
                style={{ color: "white" }}
              >
                ›
              </button>
            </>
          )}

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={ring.realPhotos[realPhotoIndex]}
            alt={`${ring.name} ภาพถ่ายจริง ${realPhotoIndex + 1}`}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-full object-contain"
          />

          {ring.realPhotos.length > 1 && (
            <p
              className="fixed bottom-4 left-1/2 -translate-x-1/2 text-xs font-sans"
              style={{ color: "rgba(255,255,255,0.75)" }}
            >
              {realPhotoIndex + 1} / {ring.realPhotos.length}
            </p>
          )}
        </div>
      )}

      {summaryOpen && (
        <div
          onClick={() => setSummaryOpen(false)}
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{ zIndex: 60, backgroundColor: "rgba(20,20,19,0.6)" }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto"
            style={{ backgroundColor: "var(--ivory)", border: "1px solid var(--border)" }}
          >
            <div className="flex items-center justify-between p-4" style={{ borderBottom: "1px solid var(--border)" }}>
              <p className="text-xs tracking-[0.2em] uppercase font-sans" style={{ color: "var(--charcoal)" }}>
                สรุปแบบแหวนของคุณ
              </p>
              <button
                type="button"
                onClick={() => setSummaryOpen(false)}
                aria-label="ปิด"
                className="text-lg leading-none px-1"
                style={{ color: "var(--muted)" }}
              >
                ✕
              </button>
            </div>

            <div className="p-5 flex flex-col items-center">
              <div
                className="relative w-full max-w-xs mb-4"
                style={{ aspectRatio: "1/1", backgroundColor: "var(--img-bg)", border: "1px solid var(--border)" }}
              >
                {effectiveBaseImage && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={effectiveBaseImage}
                    alt={ring.name}
                    className="absolute inset-0 w-full h-full object-contain"
                    style={{
                      ...(effectiveColorFilter ? { filter: effectiveColorFilter } : {}),
                      ...(baseImageTransform ? { transform: baseImageTransform } : {}),
                    }}
                  />
                )}
                {selectedChoices.map((c) =>
                  c.overlayImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={c.id}
                      src={c.overlayImage}
                      alt=""
                      className="absolute"
                      style={{
                        left: `${c.overlayX}%`,
                        top: `${c.overlayY}%`,
                        width: `${c.overlayWidth}%`,
                        transform: `translate(-50%, -50%) rotate(${c.overlayRotation}deg)`,
                      }}
                    />
                  ) : null
                )}
              </div>

              <h3 className="text-base tracking-wide mb-1 text-center" style={{ color: "var(--charcoal)" }}>
                {ring.name}
              </h3>
              {presalePercent !== null ? (
                <p className="flex items-baseline justify-center gap-2 mb-4">
                  <span className="text-sm font-sans" style={{ color: "var(--muted)", textDecoration: "line-through" }}>{THB(totalPrice)}</span>
                  <span className="text-lg font-sans font-light" style={{ color: "#C0392B" }}>{THB(displayPrice)}</span>
                </p>
              ) : (
                <p className="text-lg font-sans font-light mb-4" style={{ color: "var(--gold)" }}>{THB(totalPrice)}</p>
              )}

              {summaryRows.length > 0 && (
                <div className="w-full mb-4">
                  {summaryRows.map((row, i) => (
                    <div
                      key={i}
                      className="flex justify-between gap-3 py-2 text-sm font-sans"
                      style={{ borderBottom: "1px solid var(--border)" }}
                    >
                      <span style={{ color: "var(--muted)" }}>{row.label}</span>
                      <span className="text-right" style={{ color: "var(--charcoal)" }}>{row.value}</span>
                    </div>
                  ))}
                </div>
              )}

              {meaningSummary && (
                <p className="text-sm font-sans text-center mb-4 leading-relaxed" style={{ color: "var(--charcoal)" }}>
                  {meaningSummary.generatedSummary}
                </p>
              )}

              <p className="text-sm font-sans text-center mb-4" style={{ color: "var(--charcoal)" }}>
                แคปหน้าจอนี้แล้วส่งให้แอดมินทางไลน์ได้เลยค่ะ
              </p>

              <a
                href="https://lin.ee/U9D2iyG"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => { clickedLineRef.current = true; if (!skipTracking) trackCustomRingEvent("line_click", ring.id); }}
                className="w-full text-center py-3.5 text-xs tracking-widest uppercase font-sans transition-opacity hover:opacity-80"
                style={{ border: "1px solid var(--charcoal)", color: "white", backgroundColor: "var(--charcoal)" }}
              >
                ไปที่ไลน์
              </a>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
