import { NextResponse } from "next/server";
import { getSetting, setSetting } from "@/lib/settings";
import { DEFAULT_CUSTOM_RINGS_PRESALE, type CustomRingsPresaleConfig } from "@/lib/custom-rings-presale-config";
import { isAdminRequest } from "@/lib/admin-auth";

export async function GET() {
  const config = await getSetting<CustomRingsPresaleConfig>("custom-rings-presale", DEFAULT_CUSTOM_RINGS_PRESALE);
  return NextResponse.json(config);
}

export async function PUT(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json();
  const config: CustomRingsPresaleConfig = {
    enabled: Boolean(body.enabled),
    percent: Number(body.percent) || 0,
    startsAt: String(body.startsAt ?? ""),
    endsAt: String(body.endsAt ?? ""),
    bannerTitle: String(body.bannerTitle ?? ""),
    bannerMessage: String(body.bannerMessage ?? ""),
  };
  await setSetting("custom-rings-presale", config);
  return NextResponse.json(config);
}
