import { NextResponse } from "next/server";
import { trackCustomRingsPageView, trackCustomRingEvent, type CustomRingEventKind } from "@/lib/custom-rings-tracking";

const RING_EVENT_KINDS: CustomRingEventKind[] = ["ring_view", "summary_open", "line_click"];

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const type = body?.type;

  if (type === "page_view") {
    await trackCustomRingsPageView();
  } else if (RING_EVENT_KINDS.includes(type)) {
    const ringId = Number(body?.ringId);
    if (!Number.isFinite(ringId)) {
      return NextResponse.json({ error: "Invalid ringId" }, { status: 400 });
    }
    await trackCustomRingEvent(type, ringId);
  } else {
    return NextResponse.json({ error: "Invalid type" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
