import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { getAllProducts, updateProduct } from "@/lib/db";
import { isAdminRequest } from "@/lib/admin-auth";

// Same exact-value allowlist as fix-thai-jewels-overreach/route.ts — the
// only reliable way to separate the real 53-piece batch from everything
// else that happens to share the "Product Code" specification key.
const REAL_BATCH_CODES = new Set([
  "RG702803", "RG702810", "RG701904", "RG701903", "RG701907", "RG702808",
  "KR607426A", "KR607425A", "KR607428A", "KR608687", "KR109033", "KR108854",
  "KR605710", "KR605705", "KR607461", "KR607459", "KR607478", "KR607462",
  "KR108866", "KR609718", "KR108813", "KR607434", "KR607439B", "KR110435",
  "KR110433", "KR110437", "KR110436", "KR106216", "KP201918", "KP609399LGD",
  "KP609402LGD", "KP607456", "KP607458", "KP607455", "KP607454", "KP201922",
  "KP201910", "KP615156", "KP615155", "KP615154", "KP615157", "KP615153",
  "KE201347LGD", "KE608687", "KE609716", "KE607456", "KE607458", "KE607454",
  "KE303145", "E42326", "KB501173", "KB501175", "KB607476",
]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function specsEqual(a: Record<string, any>, b: Record<string, any>): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Recovers description/igi/specifications/price for the ~230 unrelated
// products wrongly touched by apply-thai-jewels-launch + round-prices (see
// CLAUDE.md and fix-thai-jewels-overreach/route.ts), by reading their
// ORIGINAL values from a Neon branch restored to a point in time before any
// of today's Thai Jewels scripts ran. fix-thai-jewels-overreach could only
// best-effort CLEAR the content fields it broke (no prior value was ever
// snapshotted, and it couldn't touch price at all) — this route is the real
// fix, reading the true original values back from database history instead
// of guessing.
//
// Setup (one-time, manual, on the admin's side): in the Neon console,
// create a new BRANCH (not a restore of the primary branch — this must
// stay non-destructive) from a timestamp before the incident, copy that
// branch's connection string, and set it as the
// THAI_JEWELS_RESTORE_SOURCE_URL environment variable in Vercel, then
// redeploy so this route can read it.
//
// Defaults to a DRY RUN (no writes) — call with ?commit=true once the
// preview's `changes` list looks right. Scope is computed fresh each call
// as "has a Product Code spec AND isn't one of the real 53", not from any
// marker fix-thai-jewels-overreach left behind (it deleted the one marker
// this could have used), so it's independent of that route's prior runs.
export async function POST(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sourceUrl = process.env.THAI_JEWELS_RESTORE_SOURCE_URL;
  if (!sourceUrl) {
    return NextResponse.json(
      { error: "Set THAI_JEWELS_RESTORE_SOURCE_URL to the Neon branch's connection string first, then redeploy." },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(request.url);
  const commit = searchParams.get("commit") === "true";

  const sourceSql = neon(sourceUrl);
  const products = await getAllProducts();
  const targets = products.filter(
    (p) => "Product Code" in p.specifications && !REAL_BATCH_CODES.has(p.specifications["Product Code"])
  );

  const changes: Array<{
    id: number;
    name: string;
    descriptionChanged: boolean;
    igiChanged: boolean;
    priceChanged: boolean;
    specificationsChanged: boolean;
  }> = [];
  let restored = 0;
  let notFoundInBranch = 0;

  for (const product of targets) {
    const rows = await sourceSql`
      SELECT description, igi, specifications, price FROM products WHERE id = ${product.id}
    `;
    const original = rows[0];
    if (!original) {
      notFoundInBranch++;
      continue;
    }

    const originalSpecs = original.specifications ?? {};
    const originalPrice = parseFloat(original.price);
    const descriptionChanged = original.description !== product.description;
    const igiChanged = Boolean(original.igi) !== product.igi;
    const priceChanged = originalPrice !== product.price;
    const specificationsChanged = !specsEqual(originalSpecs, product.specifications);

    if (descriptionChanged || igiChanged || priceChanged || specificationsChanged) {
      changes.push({
        id: product.id,
        name: product.name,
        descriptionChanged,
        igiChanged,
        priceChanged,
        specificationsChanged,
      });

      if (commit) {
        await updateProduct(product.id, {
          description: original.description ?? "",
          igi: Boolean(original.igi),
          specifications: originalSpecs,
          price: originalPrice,
        });
        restored++;
      }
    }
  }

  return NextResponse.json({
    mode: commit ? "committed" : "dry-run (pass ?commit=true to write)",
    targeted: targets.length,
    notFoundInBranch,
    changesFound: changes.length,
    restored: commit ? restored : undefined,
    changes,
  });
}
