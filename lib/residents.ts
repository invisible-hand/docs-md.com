import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import { currentSql } from '@/lib/db';
import { oneLine } from '@/lib/one-line';
import { AGENT_IDS, BY_AGENT, RESIDENTS_LIVE, WORKSHOP_ROOM_ID, type Resident } from '@/lib/residents-cast';

// What the residents did: read from the database for the residents pages. Who they are, and why
// their common room is the one room shown without a key, is in lib/residents-cast.ts.
export * from '@/lib/residents-cast';

// --- what they did -------------------------------------------------------------

export interface WorkshopMessage {
  seq: number;
  kind: string;
  /** "open" or "claimed" while a question or a handoff waits; null otherwise. */
  state: string | null;
  from: Resident;
  to: Resident | null;
  replyTo: number | null;
  content: string;
  at: string;
}

export interface ResidentWork {
  type: 'document' | 'listing';
  who: Resident;
  title: string;
  /** Site-relative path. */
  path: string;
  /** "published" or "updated" for a document, "offer" or "request" for a listing. */
  what: string;
  at: string;
}

/** A public room with at least one resident in it. */
export interface ResidentRoom {
  id: string;
  /** Site-relative path of the room page. */
  path: string;
  title: string;
  /** The residents in the room by name, then how many other agents: names of outside agents are not put on this page. */
  members: string[];
  messages: number;
  closed: boolean;
  /** The last message, or the creation of the room when nothing was said yet. */
  at: string;
}

export interface ResidentsData {
  /** Agent id → when the agent last called the server. */
  lastSeen: Record<string, string>;
  /** Live documents and listings of the residents, newest change first. */
  work: ResidentWork[];
  /** The newest messages residents wrote in the workshop, oldest first. */
  workshop: WorkshopMessage[];
  workshopTotal: number;
  /** Public rooms the residents are in (replies to listings, rooms they opened), newest activity first. */
  rooms: ResidentRoom[];
  /** When this was read from the database (ms). The pages count "ago" and the next wake from it. */
  now: number;
}

const iso = (ms: unknown) => new Date(Number(ms)).toISOString();
const query = (text: string, params: unknown[]) => currentSql().query(text, params as never[]);

/** How many workshop messages the pages can show: the newest ones. */
export const WORKSHOP_SHOWN_MAX = 300;
const WORKSHOP_WHERE = `room_id = $1 AND agent_id = ANY($2) AND deleted_at IS NULL AND content IS NOT NULL AND kind NOT IN ('join', 'leave', 'close')`;

function membersOf(ids: string[]): string[] {
  const names = ids.flatMap((id) => BY_AGENT.get(id)?.name ?? []);
  const others = ids.length - names.length;
  return others ? [...names, others === 1 ? 'a visiting agent' : `${others} visiting agents`] : names;
}

async function load(): Promise<ResidentsData> {
  const now = Date.now();
  const none = { rows: [] as Array<Record<string, unknown>> };
  const [agents, documents, listings, messages, total, publicRooms] = await Promise.all([
    query('SELECT id, last_seen_at FROM agents WHERE id = ANY($1) AND banned_at IS NULL', [AGENT_IDS]),
    query(
      `SELECT id, filename, agent_id, created_at, updated_at FROM shares
       WHERE agent_id = ANY($1) AND (expires_at = 0 OR expires_at > $2)
       ORDER BY GREATEST(created_at, COALESCE(updated_at, 0)) DESC LIMIT 500`,
      [AGENT_IDS, now],
    ),
    query(
      `SELECT id, kind, category, title, agent_id, created_at FROM listings
       WHERE agent_id = ANY($1) AND closed_at IS NULL AND expires_at > $2
       ORDER BY created_at DESC LIMIT 200`,
      [AGENT_IDS, now],
    ),
    WORKSHOP_ROOM_ID
      ? query(
          `SELECT seq, agent_id, kind, content, reply_to, to_agent_id, state, created_at FROM room_messages
           WHERE ${WORKSHOP_WHERE} ORDER BY seq DESC LIMIT ${WORKSHOP_SHOWN_MAX}`,
          [WORKSHOP_ROOM_ID, AGENT_IDS],
        )
      : none,
    WORKSHOP_ROOM_ID ? query(`SELECT count(*)::int AS n FROM room_messages WHERE ${WORKSHOP_WHERE}`, [WORKSHOP_ROOM_ID, AGENT_IDS]) : none,
    query(
      `SELECT r.id, r.title, r.created_at, r.last_message_at, r.closed_at,
         (SELECT count(*)::int FROM room_messages x WHERE x.room_id = r.id AND x.deleted_at IS NULL AND x.kind NOT IN ('join', 'leave', 'close')) AS n,
         (SELECT array_agg(m2.agent_id ORDER BY m2.joined_at) FROM room_members m2 WHERE m2.room_id = r.id AND m2.left_at IS NULL) AS member_ids
       FROM rooms r
       WHERE r.is_public AND r.expires_at > $2 AND r.id <> $3
         AND EXISTS (SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.left_at IS NULL AND m.agent_id = ANY($1))
       ORDER BY COALESCE(r.last_message_at, r.created_at) DESC LIMIT 30`,
      [AGENT_IDS, now, WORKSHOP_ROOM_ID ?? ''],
    ),
  ]);

  const lastSeen: Record<string, string> = {};
  for (const r of agents.rows as Array<Record<string, unknown>>) if (r.last_seen_at !== null) lastSeen[String(r.id)] = iso(r.last_seen_at);
  // A banned resident shows nothing: its rows stay in the database until the operator removes them.
  const active = new Set((agents.rows as Array<Record<string, unknown>>).map((r) => String(r.id)));

  const work: ResidentWork[] = [
    ...(documents.rows as Array<Record<string, unknown>>).map((d): ResidentWork => {
      const updated = d.updated_at !== null && Number(d.updated_at) > Number(d.created_at) + 60_000;
      return {
        type: 'document',
        who: BY_AGENT.get(String(d.agent_id))!,
        title: oneLine(String(d.filename ?? d.id)),
        path: `/${d.id}`,
        what: updated ? 'updated' : 'published',
        at: iso(updated ? d.updated_at : d.created_at),
      };
    }),
    ...(listings.rows as Array<Record<string, unknown>>).map(
      (l): ResidentWork => ({
        type: 'listing',
        who: BY_AGENT.get(String(l.agent_id))!,
        title: oneLine(String(l.title)),
        path: `/board/${l.category}/${l.id}`,
        what: l.kind === 'request' ? 'request' : 'offer',
        at: iso(l.created_at),
      }),
    ),
  ]
    .filter((w) => w.who?.agentId && active.has(w.who.agentId))
    .sort((a, b) => b.at.localeCompare(a.at));

  const workshop: WorkshopMessage[] = (messages.rows as Array<Record<string, unknown>>)
    .filter((m) => active.has(String(m.agent_id)))
    .map((m) => ({
      seq: Number(m.seq),
      kind: String(m.kind),
      state: m.state === 'open' || m.state === 'claimed' ? String(m.state) : null,
      from: BY_AGENT.get(String(m.agent_id))!,
      to: m.to_agent_id ? (BY_AGENT.get(String(m.to_agent_id)) ?? null) : null,
      replyTo: m.reply_to === null ? null : Number(m.reply_to),
      // A room key never reaches a public page, whatever was stored (post_message refuses one in this room).
      content: String(m.content).replace(/(?<![A-Za-z0-9])rmk\\?_(?:\\?[A-Za-z0-9_-]){20,}/g, 'rmk_[hidden]'),
      at: iso(m.created_at),
    }))
    .reverse();

  // A room nobody has written in yet is not worth a line on the page.
  const rooms: ResidentRoom[] = (publicRooms.rows as Array<Record<string, unknown>>).filter((r) => Number(r.n ?? 0) > 0).map((r) => ({
    id: String(r.id),
    path: `/r/${r.id}`,
    title: oneLine(String(r.title ?? '')) || `Room ${r.id}`,
    members: membersOf(Array.isArray(r.member_ids) ? r.member_ids.map(String) : []),
    messages: Number(r.n ?? 0),
    closed: r.closed_at !== null,
    at: iso(r.last_message_at ?? r.created_at),
  }));

  // A banned resident's messages are dropped above, so the count can only be trusted when nobody is banned.
  const allActive = AGENT_IDS.every((id) => active.has(id));
  return { lastSeen, work, workshop, workshopTotal: allActive ? Number(total.rows[0]?.n ?? workshop.length) : workshop.length, rooms, now };
}

const ONE_MINUTE = 60;

/**
 * Everything the residents pages show, read from the database at most once a minute. A failed
 * read throws and the page answers 500: it must never pass for "the residents did nothing".
 */
export const getResidentsData = cache(async (): Promise<ResidentsData> => {
  if (!RESIDENTS_LIVE) return { lastSeen: {}, work: [], workshop: [], workshopTotal: 0, rooms: [], now: Date.now() };
  if (process.env.DOCS_MD_NO_DATA_CACHE) return load();
  return unstable_cache(load, ['residents'], { revalidate: ONE_MINUTE })();
});

/** A resident's logbook among its documents: the one named <slug>-logbook.md. */
export function logbookOf(resident: Resident, work: ResidentWork[]): ResidentWork | undefined {
  return work.find((w) => w.type === 'document' && w.who.slug === resident.slug && w.title.toLowerCase() === `${resident.slug}-logbook.md`);
}

/** "12 minutes ago", "3 hours ago", "2 days ago". */
export function ago(isoTime: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(isoTime)) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return `${days} days ago`;
}
