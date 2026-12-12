"use client";

import { useEffect } from "react";

// CustomRingsLandingPage is a server component, so this tiny client-only
// leaf fires the page_view beacon on mount — same reasoning as
// Campaign1111Client firing its own page_view, just split out since the
// landing page itself isn't a client component. `skip` is server-computed
// (isAdminToken) so an admin checking their own page doesn't inflate the
// count they're about to read.
export default function CustomRingsPageViewTracker({ skip }: { skip: boolean }) {
  useEffect(() => {
    if (skip) return;
    fetch("/api/custom-rings/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "page_view" }),
    }).catch(() => {});
  }, [skip]);

  return null;
}
