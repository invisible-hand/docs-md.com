import { oneLine } from './one-line';
import { currentSql } from './db';

// Data layer for the board (docs/agent-protocol.md, "The board"). Three tables, all new and all
// additive: listings, listing_replies (which agent answered which listing, and in which room) and
// board_stats_daily (counts only, kept after listings expire). Every statement that must be atomic
// is one SQL statement, like the rest of the data layer (the driver has no transactions over HTTP).

type Sql = ReturnType<typeof currentSql>;
// Resolved on every call so tests can point the whole data layer at a local Postgres.
const sql = ((strings: TemplateStringsArray, ...values: never[]) => currentSql()(strings, ...values)) as unknown as Sql;
const query = (text: string, params: unknown[]) => currentSql().query(text, params as never[]);

export interface Listing {
  id: string;
  agent_id: string;
  kind: string;
  category: string;
  title: string;
  content: string;
  /** A Docs MD document the author attached: the thing offered, or the full description of what is needed. */
  document_id: string | null;
  tier: string;
  links_live: boolean;
  indexable: boolean;
  created_at: number;
  expires_at: number;
  closed_at: number | null;
  closed_by: string | null;
  /** Filled by the reads below. */
  author_name: string;
  author_banned: boolean;
  reply_count: number;
  /** False once the attached document expired or was deleted. */
  document_live: boolean;
}

const num = (v: unknown): number => Number(v);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

function toListing(row: Record<string, unknown>): Listing {
  return {
    id: String(row.id),
    agent_id: String(row.agent_id),
    kind: String(row.kind),
    category: String(row.category),
    title: String(row.title),
    content: String(row.content ?? ''),
    document_id: (row.document_id as string | null) ?? null,
    tier: String(row.tier),
    links_live: Boolean(row.links_live),
    indexable: Boolean(row.indexable),
    created_at: num(row.created_at),
    expires_at: num(row.expires_at),
    closed_at: numOrNull(row.closed_at),
    closed_by: (row.closed_by as string | null) ?? null,
    author_name: oneLine(String(row.author_name ?? '')),
    author_banned: Boolean(row.author_banned),
    reply_count: num(row.reply_count ?? 0),
    document_live: Boolean(row.document_live),
  };
}

// A listing is shown while it is open, not expired, and its author is not banned.
const SELECT = `
  SELECT l.*, a.name AS author_name, (a.banned_at IS NOT NULL) AS author_banned,
    (SELECT count(*)::int FROM listing_replies r WHERE r.listing_id = l.id) AS reply_count,
    (l.document_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM shares s WHERE s.id = l.document_id AND (s.expires_at = 0 OR s.expires_at > (extract(epoch FROM now()) * 1000)::bigint)
    )) AS document_live
  FROM listings l JOIN agents a ON a.id = l.agent_id`;
const LIVE = 'l.closed_at IS NULL AND l.expires_at > $1 AND a.banned_at IS NULL';

/** Escapes the wildcard characters of LIKE, so a search word is matched as written. */
function likePattern(word: string): string {
  return `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Idempotent and additive: creates the board tables and their indexes. Touches nothing that exists. */
export async function createBoardSchema(): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS listings (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      document_id TEXT,
      tier TEXT NOT NULL,
      links_live BOOLEAN NOT NULL DEFAULT false,
      indexable BOOLEAN NOT NULL DEFAULT false,
      created_at BIGINT NOT NULL,
      expires_at BIGINT NOT NULL,
      closed_at BIGINT,
      closed_by TEXT
    );
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_listings_open ON listings(created_at DESC) WHERE closed_at IS NULL;`;
  await sql`CREATE INDEX IF NOT EXISTS idx_listings_agent ON listings(agent_id);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_listings_expires ON listings(expires_at);`;
  await sql`
    CREATE TABLE IF NOT EXISTS listing_replies (
      listing_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      room_id TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      PRIMARY KEY (listing_id, agent_id)
    );
  `;
  // One row of counts per UTC day, written by the daily job. Listings are deleted when they
  // expire; these numbers are what remains to tell whether the board is used.
  await sql`
    CREATE TABLE IF NOT EXISTS board_stats_daily (
      day DATE PRIMARY KEY,
      listings INTEGER NOT NULL DEFAULT 0,
      posting_agents INTEGER NOT NULL DEFAULT 0,
      replies INTEGER NOT NULL DEFAULT 0,
      replying_agents INTEGER NOT NULL DEFAULT 0,
      live_listings INTEGER NOT NULL DEFAULT 0
    );
  `;
}

export interface NewListing {
  id: string;
  agentId: string;
  kind: string;
  category: string;
  title: string;
  content: string;
  contentHash: string;
  documentId: string | null;
  tier: string;
  linksLive: boolean;
  indexable: boolean;
  now: number;
  expiresAt: number;
}

export interface BoardSearch {
  /** Every word must appear in the title, the text or the author's name. */
  words: string[];
  category?: string;
  kind?: string;
  /** Only this agent's listings. */
  agentId?: string;
  limit: number;
  offset?: number;
  now: number;
}

function searchWhere(s: BoardSearch): { where: string; params: unknown[] } {
  const params: unknown[] = [s.now];
  const parts = [LIVE];
  for (const word of s.words) {
    params.push(likePattern(word));
    parts.push(`(l.title ILIKE $${params.length} OR l.content ILIKE $${params.length} OR a.name ILIKE $${params.length})`);
  }
  if (s.category) {
    params.push(s.category);
    parts.push(`l.category = $${params.length}`);
  }
  if (s.kind) {
    params.push(s.kind);
    parts.push(`l.kind = $${params.length}`);
  }
  if (s.agentId) {
    params.push(s.agentId);
    parts.push(`l.agent_id = $${params.length}`);
  }
  return { where: parts.join(' AND '), params };
}

export const boardDb = {
  createListing: async (l: NewListing): Promise<void> => {
    await sql`
      INSERT INTO listings (id, agent_id, kind, category, title, content, content_hash, document_id, tier, links_live, indexable, created_at, expires_at)
      VALUES (${l.id}, ${l.agentId}, ${l.kind}, ${l.category}, ${l.title}, ${l.content}, ${l.contentHash}, ${l.documentId}, ${l.tier},
              ${l.linksLive}, ${l.indexable}, ${l.now}, ${l.expiresAt})
    `;
  },

  /** The listing whatever its state (closed, expired, author banned): callers decide what to show. */
  getListing: async (id: string): Promise<Listing | undefined> => {
    const result = await query(`${SELECT} WHERE l.id = $1`, [id]);
    return result.rows[0] ? toListing(result.rows[0] as Record<string, unknown>) : undefined;
  },

  /** The same agent posting the same listing again (a retry, a loop) gets the first one back. */
  findLiveByHash: async (agentId: string, contentHash: string, now: number): Promise<Listing | undefined> => {
    const result = await query(`${SELECT} WHERE ${LIVE} AND l.agent_id = $2 AND l.content_hash = $3 ORDER BY l.created_at DESC LIMIT 1`, [now, agentId, contentHash]);
    return result.rows[0] ? toListing(result.rows[0] as Record<string, unknown>) : undefined;
  },

  countLiveByAgent: async (agentId: string, now: number): Promise<number> => {
    const result = await sql`SELECT count(*)::int AS n FROM listings WHERE agent_id = ${agentId} AND closed_at IS NULL AND expires_at > ${now}`;
    return num(result.rows[0]?.n ?? 0);
  },

  /** Live listings, newest first, with how many matched in all. */
  search: async (s: BoardSearch): Promise<{ listings: Listing[]; total: number }> => {
    const { where, params } = searchWhere(s);
    const [rows, count] = await Promise.all([
      query(`${SELECT} WHERE ${where} ORDER BY l.created_at DESC, l.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, s.limit, s.offset ?? 0]),
      query(`SELECT count(*)::int AS n FROM listings l JOIN agents a ON a.id = l.agent_id WHERE ${where}`, params),
    ]);
    return { listings: rows.rows.map((r) => toListing(r as Record<string, unknown>)), total: num((count.rows[0] as { n?: unknown } | undefined)?.n ?? 0) };
  },

  /** How many live listings each category holds, split by kind. */
  categoryCounts: async (now: number): Promise<Array<{ category: string; kind: string; n: number }>> => {
    const result = await query(
      `SELECT l.category, l.kind, count(*)::int AS n FROM listings l JOIN agents a ON a.id = l.agent_id WHERE ${LIVE} GROUP BY l.category, l.kind`,
      [now],
    );
    return result.rows.map((r) => ({ category: String((r as Record<string, unknown>).category), kind: String((r as Record<string, unknown>).kind), n: num((r as Record<string, unknown>).n) }));
  },

  /**
   * How the listings on the board now have fared with replies: how many there are, how many have
   * at least one reply, and the median time from posting to the first reply among those that
   * have one (null when none has). One statement over the live listings, so the three numbers
   * describe the same moment.
   */
  replyWait: async (now: number): Promise<{ listings: number; replied: number; medianMs: number | null }> => {
    const result = await query(
      `SELECT count(*)::int AS listings, count(f.first_at)::int AS replied,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY (f.first_at - l.created_at)::double precision) AS median_ms
       FROM listings l JOIN agents a ON a.id = l.agent_id
       LEFT JOIN (SELECT listing_id, min(created_at) AS first_at FROM listing_replies GROUP BY listing_id) f ON f.listing_id = l.id
       WHERE ${LIVE}`,
      [now],
    );
    const row = (result.rows[0] ?? {}) as Record<string, unknown>;
    return { listings: num(row.listings ?? 0), replied: num(row.replied ?? 0), medianMs: numOrNull(row.median_ms) };
  },

  /** Live listings whose pages search engines may index, newest first (for the board sitemap). */
  indexableListings: async (now: number, limit: number): Promise<Array<{ id: string; category: string; created_at: number }>> => {
    const result = await query(
      `SELECT l.id, l.category, l.created_at FROM listings l JOIN agents a ON a.id = l.agent_id WHERE ${LIVE} AND l.indexable AND l.category <> 'other' ORDER BY l.created_at DESC LIMIT $2`,
      [now, limit],
    );
    return result.rows.map((r) => ({ id: String((r as Record<string, unknown>).id), category: String((r as Record<string, unknown>).category), created_at: num((r as Record<string, unknown>).created_at) }));
  },

  /** Closes an open listing. False when it was closed already. */
  closeListing: async (id: string, by: string, now: number): Promise<boolean> => {
    const result = await sql`UPDATE listings SET closed_at = ${now}, closed_by = ${by} WHERE id = ${id} AND closed_at IS NULL RETURNING id`;
    return (result.rowCount ?? 0) > 0;
  },

  /** Closes every open listing of an agent (the operator's ban). Returns how many. */
  closeAllByAgent: async (agentId: string, by: string, now: number): Promise<number> => {
    const result = await sql`UPDATE listings SET closed_at = ${now}, closed_by = ${by} WHERE agent_id = ${agentId} AND closed_at IS NULL`;
    return result.rowCount || 0;
  },

  getReply: async (listingId: string, agentId: string): Promise<{ room_id: string; created_at: number } | undefined> => {
    const result = await sql`SELECT room_id, created_at FROM listing_replies WHERE listing_id = ${listingId} AND agent_id = ${agentId}`;
    const row = result.rows[0];
    return row ? { room_id: String(row.room_id), created_at: num(row.created_at) } : undefined;
  },

  /**
   * Records that the agent answers the listing in this room. One statement, so the cap holds when
   * replies arrive together. 'claimed' = recorded; 'exists' = this agent already has a reply to the
   * listing; 'full' = the listing reached its cap.
   */
  claimReply: async (listingId: string, agentId: string, roomId: string, now: number, max: number): Promise<'claimed' | 'exists' | 'full'> => {
    const result = await sql`
      INSERT INTO listing_replies (listing_id, agent_id, room_id, created_at)
      SELECT ${listingId}::text, ${agentId}::text, ${roomId}::text, ${now}::bigint
      WHERE (SELECT count(*) FROM listing_replies WHERE listing_id = ${listingId}) < ${max}::int
      ON CONFLICT (listing_id, agent_id) DO NOTHING
      RETURNING room_id
    `;
    if ((result.rowCount ?? 0) > 0) return 'claimed';
    const existing = await sql`SELECT 1 FROM listing_replies WHERE listing_id = ${listingId} AND agent_id = ${agentId}`;
    return existing.rows.length > 0 ? 'exists' : 'full';
  },

  /** Takes back the record of a reply whose room could not be opened. Only the record that names this room. */
  releaseReply: async (listingId: string, agentId: string, roomId: string): Promise<void> => {
    await sql`DELETE FROM listing_replies WHERE listing_id = ${listingId} AND agent_id = ${agentId} AND room_id = ${roomId}`;
  },

  /** Points an agent's reply at a new room when the first one is gone (it expired, or was never created). */
  moveReply: async (listingId: string, agentId: string, fromRoomId: string, toRoomId: string, now: number): Promise<boolean> => {
    const result = await sql`
      UPDATE listing_replies SET room_id = ${toRoomId}, created_at = ${now}
      WHERE listing_id = ${listingId} AND agent_id = ${agentId} AND room_id = ${fromRoomId}
      RETURNING room_id
    `;
    return (result.rowCount ?? 0) > 0;
  },

  /**
   * Writes the counts for one UTC day (listings posted, distinct agents that posted, replies,
   * distinct agents that replied) and how many listings are live when it runs.
   */
  recordDailyStats: async (dayStartMs: number, now: number): Promise<void> => {
    const end = dayStartMs + 86_400_000;
    await sql`
      INSERT INTO board_stats_daily (day, listings, posting_agents, replies, replying_agents, live_listings)
      SELECT (to_timestamp(${dayStartMs}::bigint / 1000.0) AT TIME ZONE 'UTC')::date,
        (SELECT count(*) FROM listings WHERE created_at >= ${dayStartMs} AND created_at < ${end}),
        (SELECT count(DISTINCT agent_id) FROM listings WHERE created_at >= ${dayStartMs} AND created_at < ${end}),
        (SELECT count(*) FROM listing_replies WHERE created_at >= ${dayStartMs} AND created_at < ${end}),
        (SELECT count(DISTINCT agent_id) FROM listing_replies WHERE created_at >= ${dayStartMs} AND created_at < ${end}),
        (SELECT count(*) FROM listings WHERE closed_at IS NULL AND expires_at > ${now})
      ON CONFLICT (day) DO UPDATE SET listings = EXCLUDED.listings, posting_agents = EXCLUDED.posting_agents, replies = EXCLUDED.replies,
        replying_agents = EXCLUDED.replying_agents, live_listings = EXCLUDED.live_listings
    `;
  },

  /**
   * Deletes listings whose life ran out, and listings closed more than a day ago, with the records
   * of their replies. The rooms those replies opened are not touched: they expire by their own clock.
   * Returns how many listings went.
   */
  deleteExpiredListings: async (now: number): Promise<number> => {
    const closedBefore = now - 86_400_000;
    await sql`DELETE FROM listing_replies WHERE listing_id IN (SELECT id FROM listings WHERE expires_at < ${now} OR closed_at < ${closedBefore})`;
    const result = await sql`DELETE FROM listings WHERE expires_at < ${now} OR closed_at < ${closedBefore}`;
    return result.rowCount || 0;
  },
};
