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

// One row per visit, sent once when the customer leaves the ring page (see
// CustomRingConfigurator.tsx's pagehide/visibilitychange/unmount handling)
// rather than as individual events — this is the "what did they actually
// DO, and how long did it take" layer on top of the simple view/summary/
// line funnel above: did they pick a WISH/STRENGTH/BALANCE stone, how many
// of the ring's groups did they touch at all, how long were they on the
// page. A separate table (not more custom_rings_events kinds) since each
// row needs several fields read together per visit, not one kind + one id.
async function initCustomRingSessions() {
  await sql`
    CREATE TABLE IF NOT EXISTS custom_ring_sessions (
      id BIGSERIAL PRIMARY KEY,
      ring_id INT NOT NULL,
      duration_seconds INT NOT NULL,
      groups_interacted INT NOT NULL DEFAULT 0,
      groups_total INT NOT NULL DEFAULT 0,
      selected_wish BOOLEAN NOT NULL DEFAULT FALSE,
      selected_strength BOOLEAN NOT NULL DEFAULT FALSE,
      selected_balance BOOLEAN NOT NULL DEFAULT FALSE,
      reached_summary BOOLEAN NOT NULL DEFAULT FALSE,
      clicked_line BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
}

export interface CustomRingSessionInput {
  ringId: number;
  durationSeconds: number;
  groupsInteracted: number;
  groupsTotal: number;
  selectedWish: boolean;
  selectedStrength: boolean;
  selectedBalance: boolean;
  reachedSummary: boolean;
  clickedLine: boolean;
}

export async function trackCustomRingSession(s: CustomRingSessionInput): Promise<void> {
  await initCustomRingSessions();
  await sql`
    INSERT INTO custom_ring_sessions
      (ring_id, duration_seconds, groups_interacted, groups_total, selected_wish, selected_strength, selected_balance, reached_summary, clicked_line)
    VALUES
      (${s.ringId}, ${s.durationSeconds}, ${s.groupsInteracted}, ${s.groupsTotal}, ${s.selectedWish}, ${s.selectedStrength}, ${s.selectedBalance}, ${s.reachedSummary}, ${s.clickedLine})
  `;
}

export interface CustomRingJourneyStat {
  ringId: number;
  sessions: number;
  avgDurationSeconds: number;
  avgGroupsInteracted: number;
  avgGroupsTotal: number;
  pctSelectedWish: number;
  pctSelectedStrength: number;
  pctSelectedBalance: number;
  pctReachedSummary: number;
  pctClickedLine: number;
}

export async function getCustomRingJourneyStats(): Promise<CustomRingJourneyStat[]> {
  await initCustomRingSessions();
  const rows = await sql`
    SELECT
      ring_id,
      COUNT(*)::int AS sessions,
      ROUND(AVG(duration_seconds))::int AS avg_duration_seconds,
      ROUND(AVG(groups_interacted), 1)::float AS avg_groups_interacted,
      ROUND(AVG(groups_total), 1)::float AS avg_groups_total,
      ROUND(AVG(selected_wish::int) * 100)::int AS pct_selected_wish,
      ROUND(AVG(selected_strength::int) * 100)::int AS pct_selected_strength,
      ROUND(AVG(selected_balance::int) * 100)::int AS pct_selected_balance,
      ROUND(AVG(reached_summary::int) * 100)::int AS pct_reached_summary,
      ROUND(AVG(clicked_line::int) * 100)::int AS pct_clicked_line
    FROM custom_ring_sessions
    GROUP BY ring_id
    ORDER BY sessions DESC
  `;
  return rows.map((r) => ({
    ringId: r.ring_id,
    sessions: r.sessions,
    avgDurationSeconds: r.avg_duration_seconds,
    avgGroupsInteracted: r.avg_groups_interacted,
    avgGroupsTotal: r.avg_groups_total,
    pctSelectedWish: r.pct_selected_wish,
    pctSelectedStrength: r.pct_selected_strength,
    pctSelectedBalance: r.pct_selected_balance,
    pctReachedSummary: r.pct_reached_summary,
    pctClickedLine: r.pct_clicked_line,
  }));
}
