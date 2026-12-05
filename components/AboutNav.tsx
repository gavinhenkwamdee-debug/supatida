"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ABOUT_PAGES } from "@/lib/about-config";

function trackAboutPageView(page: string) {
  fetch("/api/about/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ page }),
    keepalive: true,
  }).catch(() => {});
}

export default function AboutNav({ active, skipTracking = false }: { active: string; skipTracking?: boolean }) {
  // Once per page load, real visitors only — an admin checking their own
  // edits shouldn't inflate the number they're about to read in the
  // /admin/about stats panel. Each tab is its own route (not a client-side
  // tab switch), so this component remounts on every navigation between
  // owner/concept/location, firing once per page view as intended.
  useEffect(() => {
    if (!skipTracking) trackAboutPageView(active);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <nav className="flex flex-wrap justify-center gap-2 mb-8">
      {ABOUT_PAGES.map((p) => (
        <Link
          key={p.slug}
          href={`/about/${p.slug}`}
          className="px-3 py-2 text-xs tracking-widest uppercase font-sans transition-colors"
          style={{
            color: active === p.slug ? "var(--gold-dark)" : "var(--muted)",
            borderBottom: active === p.slug ? "2px solid var(--gold-dark)" : "2px solid transparent",
          }}
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
