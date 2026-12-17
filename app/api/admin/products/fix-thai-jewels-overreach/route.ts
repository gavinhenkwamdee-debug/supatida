import { NextResponse } from "next/server";
import { getAllProducts, updateProduct } from "@/lib/db";
import { isAdminRequest } from "@/lib/admin-auth";

// The exact 53 Style No. values from the original "Supatida_Price_Summary_
// 53pcs.xlsx" sheet — the ONLY reliable way to scope to this batch. The
// previous two attempts matched on a specification KEY ("Gold Weight", then
// "Product Code") that turned out to not be unique to this batch at all:
// "Product Code" in particular is a key many pre-existing, unrelated
// products already carry, so that version wrongly matched 283 products
// instead of 53. This list is the fix: exact VALUE matching, not key
// presence.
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

const LAUNCH_CAPTION =
  "เริ่มต้นปีใหม่ด้วยความพิเศษที่มากกว่าเดิม 🎉 คอลเลกชันนี้คัดสรรเพชร Lab-Grown เกรด E-F VS Clarity Up ทุกชิ้น และเป็นรุ่นพิเศษที่มาพร้อมใบรับรอง IGI Report Card จากการส่งออกใบเซอร์พร้อมกันครั้งใหญ่ มั่นใจได้เต็มที่ในความแท้และคุณภาพ";

// Emergency cleanup for the overreach caused by apply-thai-jewels-launch
// (and, for price, round-prices) matching 283 products instead of 53 — see
// CLAUDE.md. For every product NOT in REAL_BATCH_CODES, if it carries our
// exact injected "Diamond Quality": "E-F VS Clarity Up" value (a strong,
// specific signal that THIS script touched it, not a coincidence), this:
//   - removes that specification key entirely
//   - sets igi back to false
//   - clears description back to ""
// Each of those is a best-effort correction, not a true undo: we never
// snapshotted the prior value, so a product that already had a real IGI
// certification or a real hand-written description before today has that
// original value permanently lost — only a Neon point-in-time restore can
// recover the EXACT original text/flag. This route cannot and does not
// attempt to fix the price-rounding side of the overreach at all: rounding
// is lossy, there is no signal to tell which of the wrongly-matched
// products' prices actually got changed, so guessing would risk a SECOND
// wrong write on top of the first. That part needs the Neon restore, or the
// admin re-keying prices by hand from their own records.
export async function POST(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const products = await getAllProducts();

  const correctedRealBatch: number[] = [];
  const revertedOverreach: { id: number; name: string }[] = [];

  for (const product of products) {
    const code = product.specifications?.["Product Code"];
    const isRealBatch = code ? REAL_BATCH_CODES.has(code) : false;
    const wasLikelyTouched = product.specifications?.["Diamond Quality"] === "E-F VS Clarity Up";

    if (isRealBatch) {
      // Make sure these 53 end up in the intended final state, whatever
      // partial state the two earlier runs left them in.
      if (!wasLikelyTouched || !product.igi || product.description !== LAUNCH_CAPTION) {
        await updateProduct(product.id, {
          description: LAUNCH_CAPTION,
          igi: true,
          specifications: { ...product.specifications, "Diamond Quality": "E-F VS Clarity Up" },
        });
        correctedRealBatch.push(product.id);
      }
    } else if (wasLikelyTouched) {
      const specs = { ...product.specifications };
      delete specs["Diamond Quality"];
      await updateProduct(product.id, {
        description: "",
        igi: false,
        specifications: specs,
      });
      revertedOverreach.push({ id: product.id, name: product.name });
    }
  }

  return NextResponse.json({
    realBatchCount: REAL_BATCH_CODES.size,
    correctedRealBatch: correctedRealBatch.length,
    revertedOverreach: revertedOverreach.length,
    revertedProducts: revertedOverreach,
  });
}
