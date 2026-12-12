import { NextResponse } from "next/server";
import { getCustomRingsStats } from "@/lib/custom-rings-tracking";
import { isAdminRequest } from "@/lib/admin-auth";

export async function GET(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const stats = await getCustomRingsStats();
  return NextResponse.json(stats);
}
