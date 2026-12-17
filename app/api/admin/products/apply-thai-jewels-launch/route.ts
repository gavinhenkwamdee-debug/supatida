import { NextResponse } from "next/server";
import { getAllProducts, updateProduct } from "@/lib/db";
import { isAdminRequest } from "@/lib/admin-auth";

// The admin-chosen launch caption for the Thai Jewels Manufacturing batch
// (see CLAUDE.md) — this round genuinely came with a real IGI Report Card
// per piece, since IGI only issues one when a few hundred pieces are
// submitted together, unlike the shop's usual one-off custom orders.
const LAUNCH_CAPTION =
  "เริ่มต้นปีใหม่ด้วยความพิเศษที่มากกว่าเดิม 🎉 คอลเลกชันนี้คัดสรรเพชร Lab-Grown เกรด E-F VS Clarity Up ทุกชิ้น และเป็นรุ่นพิเศษที่มาพร้อมใบรับรอง IGI Report Card จากการส่งออกใบเซอร์พร้อมกันครั้งใหญ่ มั่นใจได้เต็มที่ในความแท้และคุณภาพ";

// One-off bulk content fixup, same "no admin UI button, triggered from the
// browser console while logged into /admin" pattern as apply-gem-prices and
// round-prices. Scoped to only the Thai Jewels batch via the "Product Code"
// specification key — written UNCONDITIONALLY by that import's parser for
// every row (see CLAUDE.md's bulk-import section) — so this must never be
// reused more broadly without re-checking that scope first. (The first
// version of this route and round-prices matched on "Gold Weight" instead,
// which that same parser only writes when the source sheet's gold-weight
// cell was a number — 4 of the 53 rows had a blank/non-numeric cell there,
// so that filter silently missed them: round 1 only updated 49.)
export async function POST(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const products = await getAllProducts();
  const batch = products.filter((p) => "Product Code" in p.specifications);

  for (const product of batch) {
    await updateProduct(product.id, {
      description: LAUNCH_CAPTION,
      igi: true,
      specifications: { ...product.specifications, "Diamond Quality": "E-F VS Clarity Up" },
    });
  }

  return NextResponse.json({ updated: batch.length });
}
