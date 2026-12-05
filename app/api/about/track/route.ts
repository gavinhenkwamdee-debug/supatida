import { NextResponse } from "next/server";
import { trackAboutPageView } from "@/lib/about-tracking";
import { ABOUT_PAGES } from "@/lib/about-config";

const VALID_PAGES = new Set(ABOUT_PAGES.map((p) => p.slug));

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const page = typeof body?.page === "string" ? body.page : "";
  if (!VALID_PAGES.has(page as (typeof ABOUT_PAGES)[number]["slug"])) {
    return NextResponse.json({ error: "Invalid page" }, { status: 400 });
  }
  await trackAboutPageView(page);
  return NextResponse.json({ ok: true });
}
