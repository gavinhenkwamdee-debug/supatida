import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

// One row per /about/{page} view — separate from the site-wide
// products.views/line_clicks counters in lib/db.ts, same reasoning as
// campaign_1111_events / styling_lookbook_events: this answers "is anyone
// visiting the About Us pages at all", broken down by which of the three
// sub-pages (owner/concept/location) they looked at.
async function initAboutTracking() {
  await sql`
    CREATE TABLE IF NOT EXISTS about_events (
      id BIGSERIAL PRIMARY KEY,
      page TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
}

export async function trackAboutPageView(page: string): Promise<void> {
  await initAboutTracking();
  await sql`INSERT INTO about_events (page) VALUES (${page})`;
}

export interface AboutPageStat {
  page: string;
  views: number;
}

export interface AboutStats {
  totalViews: number;
  byPage: AboutPageStat[]; // sorted most-viewed first
}

export async function getAboutStats(): Promise<AboutStats> {
  await initAboutTracking();
  const rows = await sql`
    SELECT page, COUNT(*)::int AS n FROM about_events
    GROUP BY page
    ORDER BY n DESC
  `;
  const byPage = rows.map((r) => ({ page: r.page as string, views: r.n as number }));
  return {
    totalViews: byPage.reduce((sum, r) => sum + r.views, 0),
    byPage,
  };
}
