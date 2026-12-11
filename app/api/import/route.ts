import { NextResponse } from "next/server";
import { createProduct } from "@/lib/db";
import { isAdminRequest } from "@/lib/admin-auth";

export async function POST(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { products, hidden } = await request.json();
    if (!Array.isArray(products) || products.length === 0)
      return NextResponse.json({ error: "No products provided" }, { status: 400 });

    // One flag for the whole batch — e.g. a new-arrivals sheet imported
    // ahead of photography/final review, kept off the live site until the
    // admin is ready to switch each one on from the Dashboard.
    const hiddenOnImport = Boolean(hidden);

    const created = [];
    for (const p of products) {
      const product = await createProduct({
        name: p.name,
        price: p.price,
        category: p.category,
        description: "",
        specifications: p.specifications || {},
        images: [],
        soldOut: false,
        hidden: hiddenOnImport,
        bestSeller: false,
        badge: null,
        igi: false,
        gci: false,
      });
      created.push(product);
    }

    return NextResponse.json({ created: created.length });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Import failed" }, { status: 500 });
  }
}
