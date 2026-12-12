import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

// One row per event — a /thewishnote page view, or a step in a specific
// ring's funnel (viewed its page, opened the LINE order-summary popup,
// clicked through to LINE). Same shape/reasoning as
// styling_lookbook_events: separate from the site-wide
// products.views/line_clicks counters in lib/db.ts, since custom rings
// aren't rows in the products table at all.
async function initCustomRingsTracking() {
  await sql`
    CREATE TABLE IF NOT EXISTS custom_rings_events (
      id BIGSERIAL PRIMARY KEY,
      kind TEXT NOT NULL,
      ring_id INT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
}

export async function trackCustomRingsPageView(): Promise<void> {
  await initCustomRingsTracking();
  await sql`INSERT INTO custom_rings_events (kind) VALUES ('page_view')`;
}

export type CustomRingEventKind = "ring_view" | "summary_open" | "line_click";

export async function trackCustomRingEvent(kind: CustomRingEventKind, ringId: number): Promise<void> {
  await initCustomRingsTracking();
  await sql`INSERT INTO custom_rings_events (kind, ring_id) VALUES (${kind}, ${ringId})`;
}

// Funnel per ring: how many landed on its page, how many got as far as
// opening the LINE order-summary popup, how many actually clicked through
// to LINE — each step is a subset of the one before, read top-to-bottom as
// "how far did they get".
export interface CustomRingFunnelStat {
  ringId: number;
  ringViews: number;
  summaryOpens: number;
  lineClicks: number;
}

export interface CustomRingsStats {
  pageViews: number;
  rings: CustomRingFunnelStat[]; // sorted by ringViews, most-visited first
}

export async function getCustomRingsStats(): Promise<CustomRingsStats> {
  await initCustomRingsTracking();
  const [pageViewRows, rows] = await Promise.all([
    sql`SELECT COUNT(*)::int AS n FROM custom_rings_events WHERE kind = 'page_view'`,
    sql`
      SELECT
        ring_id,
        COUNT(*) FILTER (WHERE kind = 'ring_view')::int AS ring_views,
        COUNT(*) FILTER (WHERE kind = 'summary_open')::int AS summary_opens,
        COUNT(*) FILTER (WHERE kind = 'line_click')::int AS line_clicks
      FROM custom_rings_events
      WHERE ring_id IS NOT NULL
      GROUP BY ring_id
      ORDER BY ring_views DESC
    `,
  ]);
  return {
    pageViews: pageViewRows[0]?.n ?? 0,
    rings: rows.map((r) => ({
      ringId: r.ring_id,
      ringViews: r.ring_views,
      summaryOpens: r.summary_opens,
      lineClicks: r.line_clicks,
    })),
  };
}
