import { NextResponse } from "next/server";
import { trackCustomRingSession } from "@/lib/custom-rings-tracking";

// Sent via navigator.sendBeacon (see CustomRingConfigurator.tsx), so the
// body arrives as a Blob with no custom headers — request.json() still
// works since the Blob was constructed with type: "application/json".
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const ringId = Number(body?.ringId);
  const durationSeconds = Number(body?.durationSeconds);
  if (!Number.isFinite(ringId) || !Number.isFinite(durationSeconds)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  await trackCustomRingSession({
    ringId,
    // Clamp duration to something sane — a stuck/background tab left open
    // for hours shouldn't skew the average into something meaningless.
    durationSeconds: Math.min(Math.max(0, Math.round(durationSeconds)), 3600),
    groupsInteracted: Math.max(0, Math.round(Number(body?.groupsInteracted) || 0)),
    groupsTotal: Math.max(0, Math.round(Number(body?.groupsTotal) || 0)),
    selectedWish: Boolean(body?.selectedWish),
    selectedStrength: Boolean(body?.selectedStrength),
    selectedBalance: Boolean(body?.selectedBalance),
    reachedSummary: Boolean(body?.reachedSummary),
    clickedLine: Boolean(body?.clickedLine),
  });

  return NextResponse.json({ ok: true });
}
