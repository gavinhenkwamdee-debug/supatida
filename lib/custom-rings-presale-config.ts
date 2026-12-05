// Client-safe (no DB / next/cache imports) — the landing page, the
// configurator and the admin all share these types and helpers.
import { campaignPrice } from "./campaign-1111-config";

export interface CustomRingsPresaleConfig {
  enabled: boolean;
  percent: number;
  // ISO datetimes — both empty means "no window set" (treated as not live,
  // same as `enabled: false`, since a presale with no dates isn't really
  // scheduled yet).
  startsAt: string;
  endsAt: string;
  bannerTitle: string;
  bannerMessage: string;
}

// Shipped already configured for the requested Dec 7–11, 2026 window
// (00:00–23:59 Thailand time, ICT/UTC+7) so merging this is the "apply it"
// the admin asked for — editable afterward from /admin/custom-rings like
// any other date-driven config (campaign-1111's endsAt, same pattern).
export const DEFAULT_CUSTOM_RINGS_PRESALE: CustomRingsPresaleConfig = {
  enabled: true,
  percent: 5,
  startsAt: "2026-12-06T17:00:00.000Z",
  endsAt: "2026-12-11T16:59:59.000Z",
  bannerTitle: "พรีเซลพิเศษ!",
  bannerMessage: "แหวนคัสตอมทุกแบบลด 5% ในช่วงพรีเซลนี้เท่านั้น",
};

// Same "enabled AND within window" shape as isCampaignLive() in
// lib/campaign-1111-config.ts — live/not-live is computed fresh on every
// request from the current time, so the presale starts and ends on its own
// with no cron job or admin action needed at either edge.
export function isPresaleLive(config: CustomRingsPresaleConfig): boolean {
  if (!config.enabled) return false;
  if (!config.startsAt || !config.endsAt) return false;
  const now = Date.now();
  const start = new Date(config.startsAt).getTime();
  const end = new Date(config.endsAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return false;
  return now >= start && now <= end;
}

// Reuses the 11.11 campaign's round-up-to-next-100-baht integer math
// (lib/campaign-1111-config.ts) rather than duplicating it — a plain
// price * 0.95 can float to just above a whole hundred and a naive ceil()
// would then bump an exact price up a full 100.
export function presalePrice(price: number, percent: number): number {
  return campaignPrice(price, percent);
}
