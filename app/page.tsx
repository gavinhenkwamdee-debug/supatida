import { Suspense } from "react";
import { getAllProducts } from "@/lib/db";
import CatalogClient from "@/components/CatalogClient";
import ProductCard from "@/components/ProductCard";
import { seededShuffle } from "@/lib/shuffle";
import type { Product } from "@/lib/db";

const POPULAR_COUNT = 10;
const NEW_ARRIVALS_COUNT = 10;

interface PageProps {
  searchParams: Promise<{
    category?: string;
    minPrice?: string;
    maxPrice?: string;
  }>;
}

function filterProducts(
  products: Product[],
  category: string | undefined,
  minPrice: string | undefined,
  maxPrice: string | undefined
): Product[] {
  return products.filter((p) => {
    if (p.hidden) return false;
    if (category === "Super Sale") return p.badge === "super-sale";
    if (category && category !== "All" && p.category !== category) return false;
    if (minPrice && p.price < parseFloat(minPrice)) return false;
    if (maxPrice && p.price > parseFloat(maxPrice)) return false;
    return true;
  });
}

// Filtered views (category/price picked): newest arrivals pinned first (same
// reasoning as sortDefault below — a fresh batch shouldn't have to out-price
// everything else in its category just to be seen), then the rest in the
// original deterministic order (badged first, sold-out last, price
// ascending within each).
function sortFiltered(products: Product[]): Product[] {
  const soldOut = products.filter((p) => p.soldOut);
  const available = products.filter((p) => !p.soldOut);

  const newArrivals = [...available]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, NEW_ARRIVALS_COUNT);
  const newArrivalIds = new Set(newArrivals.map((p) => p.id));

  const rest = available
    .filter((p) => !newArrivalIds.has(p.id))
    .sort((a, b) => {
      const rank = (p: Product) => (p.badge ? 0 : 1);
      const rankDiff = rank(a) - rank(b);
      if (rankDiff !== 0) return rankDiff;
      return a.price - b.price;
    });

  return [...newArrivals, ...rest, ...soldOut];
}

// Default "All Pieces" view: newest arrivals pinned first (so a fresh batch
// is immediately visible, not buried under products that only out-rank it
// on views by virtue of having existed longer), then top-viewed popular
// items, then the rest shuffled (stable per day), sold-out always last.
function sortDefault(products: Product[]): { ordered: Product[]; popularIds: Set<number> } {
  const soldOut = products.filter((p) => p.soldOut);
  const available = products.filter((p) => !p.soldOut);

  const popular = [...available]
    .filter((p) => p.views > 0)
    .sort((a, b) => b.views - a.views)
    .slice(0, POPULAR_COUNT);
  const popularIds = new Set(popular.map((p) => p.id));

  const newArrivals = available
    .filter((p) => !popularIds.has(p.id))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, NEW_ARRIVALS_COUNT);
  const newArrivalIds = new Set(newArrivals.map((p) => p.id));

  const rest = available.filter((p) => !popularIds.has(p.id) && !newArrivalIds.has(p.id));
  const today = new Date().toISOString().slice(0, 10);
  const shuffledRest = seededShuffle(rest, today);

  return { ordered: [...newArrivals, ...popular, ...shuffledRest, ...soldOut], popularIds };
}

export default async function CatalogPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const all = await getAllProducts();
  const filtered = filterProducts(all, sp.category, sp.minPrice, sp.maxPrice);
  const hasFilters = sp.category || sp.minPrice || sp.maxPrice;

  const { ordered: products, popularIds } = hasFilters
    ? { ordered: sortFiltered(filtered), popularIds: new Set<number>() }
    : sortDefault(filtered);

  return (
    <div style={{ backgroundColor: "var(--ivory)" }} className="flex flex-col min-h-screen">
      <CatalogClient>
        <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12">
          <div className="text-center mb-10">
            <p className="text-xs tracking-[0.4em] uppercase mb-3 font-sans" style={{ color: "var(--gold)" }}>
              {sp.category && sp.category !== "All" ? sp.category : "Collections"}
            </p>
            <h2 className="text-2xl tracking-[0.1em]" style={{ color: "var(--charcoal)" }}>
              {hasFilters ? "Filtered Results" : "All Pieces"}
            </h2>
            <div className="mx-auto mt-4 w-16 h-px" style={{ backgroundColor: "var(--gold)" }} />
          </div>

          {products.length === 0 ? (
            <div className="text-center py-24">
              <p className="text-lg mb-2" style={{ color: "var(--muted)" }}>No pieces found</p>
              <p className="text-sm font-sans" style={{ color: "var(--muted)" }}>Try adjusting your filters</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-6">
              {products.map((product, i) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  priority={i < 4}
                  popular={popularIds.has(product.id)}
                />
              ))}
            </div>
          )}

          <p className="text-center mt-8 text-xs tracking-widest uppercase font-sans" style={{ color: "var(--muted)" }}>
            {products.length} {products.length === 1 ? "piece" : "pieces"} shown
          </p>
        </main>

        <footer style={{ borderTop: "1px solid var(--border)", color: "var(--muted)" }}
          className="text-center py-8 text-xs tracking-widest uppercase font-sans">
          © {new Date().getFullYear()} Supatida · Lab Grown Diamond Jewelry · All Rights Reserved
        </footer>
      </CatalogClient>
    </div>
  );
}
