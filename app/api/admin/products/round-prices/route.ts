import { NextResponse } from "next/server";
import { getAllProducts, updateProduct } from "@/lib/db";
import { isAdminRequest } from "@/lib/admin-auth";

// Rounds a price UP to the nearest value ending in 500 or 900 (never down,
// never unchanged-but-wrong — a price already ending in 500/900 is left as
// is). e.g. 15000 -> 15500, 15600 -> 15900, 15950 -> 16500.
export function roundUpTo500Or900(price: number): number {
  const thousands = Math.floor(price / 1000) * 1000;
  const remainder = price - thousands;
  if (remainder <= 500) return thousands + 500;
  if (remainder <= 900) return thousands + 900;
  return thousands + 1500;
}

// One-off bulk price fixup, triggered the same way as
// apply-gem-prices (no admin UI button — run from the browser console
// while logged into /admin). Scoped to only the "Thai Jewels Manufacturing"
// 53-piece import batch, identified by the "Product Code" specification key
// that ONLY that import's parser ever writes, and writes UNCONDITIONALLY
// for every row (see CLAUDE.md's bulk-import section) — this must never
// touch prices on products created any other way. Originally matched on
// "Gold Weight" instead, which that same parser only writes when the
// source sheet's gold-weight cell was a number — 4 of the 53 rows had a
// blank/non-numeric cell there, so that filter silently missed them.
export async function POST(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const products = await getAllProducts();
  const batch = products.filter((p) => "Product Code" in p.specifications);

  let updated = 0;
  for (const product of batch) {
    const roundedPrice = roundUpTo500Or900(product.price);
    if (roundedPrice === product.price) continue;
    await updateProduct(product.id, { price: roundedPrice });
    updated++;
  }

  return NextResponse.json({ checked: batch.length, updated });
}
