import { getAllProducts } from "@/lib/db";
import BulkImagesAdmin from "@/components/admin/BulkImagesAdmin";

export const dynamic = "force-dynamic";

// Server-rendered (not a fetch from /api/products) specifically so hidden
// products are included too — a freshly bulk-imported batch is hidden by
// default (see CLAUDE.md's bulk-import section) and is exactly the kind of
// batch this tool exists to attach photos to.
export default async function BulkImagesPage() {
  const products = await getAllProducts();
  return <BulkImagesAdmin products={products} />;
}
