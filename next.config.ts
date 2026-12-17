import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
    // Next's client Router Cache treats dynamic pages (any page reading
    // `searchParams`/cookies/etc, which is nearly every page on this site —
    // the catalog's category/price filters, product detail, custom ring
    // pages, admin) as stale for 0 seconds by default. That means clicking
    // Back always discards the cached render and re-fetches from the
    // server, which looks and feels like a hard refresh — scroll position
    // resets to the top, and the page visibly re-renders — even though the
    // URL (and so the filters in it) was never actually lost. Raising this
    // lets Back/Forward restore the cached render instantly within this
    // window instead, same as a static page already does.
    staleTimes: {
      dynamic: 30,
    },
  },
  // /custom-rings was the custom ring collection's URL before it was
  // renamed to its own brand name, /thewishnote (app/thewishnote) — permanent
  // redirect so old links/bookmarks land on the new URL instead of a dead
  // page, and so visiting the old path always shows the new one in the
  // address bar too.
  async redirects() {
    return [
      { source: "/custom-rings", destination: "/thewishnote", permanent: true },
      { source: "/custom-rings/:path*", destination: "/thewishnote/:path*", permanent: true },
    ];
  },
};

export default nextConfig;
