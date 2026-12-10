import { NextResponse } from "next/server";
import { getAllCustomRings, getCustomRingById, replaceCustomRing } from "@/lib/customRings";
import type { ChoiceInput, CustomRingChoice, CustomRingGroup, GroupInput, RingFieldsInput } from "@/lib/customRings";
import { isAdminRequest } from "@/lib/admin-auth";
import { MEANINGS_BY_CATEGORY, MEANING_PRICE, POWER_KIND_TO_MEANING_CATEGORY } from "@/lib/gemstoneMeanings";

function toChoiceInput(choice: CustomRingChoice): ChoiceInput {
  return {
    label: choice.label,
    swatchImage: choice.swatchImage,
    swatchZoom: choice.swatchZoom,
    swatchOffsetX: choice.swatchOffsetX,
    swatchOffsetY: choice.swatchOffsetY,
    swatchRotation: choice.swatchRotation,
    colorFilter: choice.colorFilter,
    overlayImage: choice.overlayImage,
    overlayX: choice.overlayX,
    overlayY: choice.overlayY,
    overlayWidth: choice.overlayWidth,
    overlayRotation: choice.overlayRotation,
    diamondShapeOverlays: choice.diamondShapeOverlays,
    baseImageOverride: choice.baseImageOverride,
    baseImageZoom: choice.baseImageZoom,
    baseImageOffsetX: choice.baseImageOffsetX,
    baseImageOffsetY: choice.baseImageOffsetY,
    priceDelta: choice.priceDelta,
    sizeSurchargePerStep: choice.sizeSurchargePerStep,
    onlyWhiteGold: choice.onlyWhiteGold,
    isWhiteGoldOption: choice.isWhiteGoldOption,
    sortOrder: choice.sortOrder,
    stoneKind: choice.stoneKind,
    shape: choice.shape,
  };
}

function toGroupInput(group: CustomRingGroup): GroupInput {
  return {
    label: group.label,
    sortOrder: group.sortOrder,
    kind: group.kind,
    placeholder: group.placeholder,
    priceDelta: group.priceDelta,
    choices: group.choices.map(toChoiceInput),
  };
}

// Applies lib/gemstoneMeanings.ts's MEANING_PRICE table to every custom
// ring's main_power/secondary_power/tertiary_power groups — those three
// kinds match their first 6 choices to a Meaning BY ARRAY POSITION (see
// CLAUDE.md's "Positional meaning-matching"), so only positions 0-5 are
// ever touched here; a group's 7th+ choice (the admin-added "ไม่เลือก" /
// None, or anything else appended after it) is left completely alone, as
// is every other group kind (generic/dropdown/text_input/metal) and every
// other field on a touched choice (swatch crops, overlay positions, etc.)
// — this only ever rewrites priceDelta.
export async function POST(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rings = await getAllCustomRings();
  let ringsUpdated = 0;
  let choicesUpdated = 0;

  for (const ringSummary of rings) {
    const ring = await getCustomRingById(ringSummary.id);
    if (!ring) continue;

    let changed = false;
    const groups: GroupInput[] = ring.groups.map((group) => {
      const category = POWER_KIND_TO_MEANING_CATEGORY[group.kind];
      if (!category) return toGroupInput(group);

      const groupInput = toGroupInput(group);
      groupInput.choices = groupInput.choices.map((choice, i) => {
        if (i >= 6) return choice;
        const meaning = MEANINGS_BY_CATEGORY[category][i];
        const price = meaning ? MEANING_PRICE[meaning.key] : undefined;
        if (price === undefined || choice.priceDelta === price) return choice;
        changed = true;
        choicesUpdated++;
        return { ...choice, priceDelta: price };
      });
      return groupInput;
    });

    if (!changed) continue;

    const fields: RingFieldsInput = {
      name: ring.name,
      description: ring.description,
      basePrice: ring.basePrice,
      baseImage: ring.baseImage,
      realPhotos: ring.realPhotos,
      enabled: ring.enabled,
    };
    await replaceCustomRing(ring.id, fields, groups);
    ringsUpdated++;
  }

  return NextResponse.json({ ringsUpdated, choicesUpdated, ringsChecked: rings.length });
}
