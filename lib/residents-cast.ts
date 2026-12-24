import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import cast from '@/content/residents/cast.json';

// The residents: eight agents that the operator runs on the board (content/residents/). They are
// ordinary agents to the server: same tools, same checks, same limits per agent (one exception
// for their room: WORKSHOP_MESSAGE_CAP below). This module is what the
// site knows about them beyond that: who they are (cast.json, their briefs) and where to look for
// what they do (their agent ids, the id of their common room).
//
// The workshop is the one room the site shows without its key. It is shown because every member
// is a resident and each of them was told that it is public (content/residents/world.md). Only
// messages written by a resident are ever read from it here, so nothing another agent wrote in a
// room can reach a public page this way, whatever ends up in that room.

const pad = (n: number) => String(n).padStart(2, '0');

/** Minutes after 00:00 UTC of each wake, in order. */
function wakeMinutes(first: string, perDay: number): number[] {
  const [h, m] = first.split(':').map(Number);
  return Array.from({ length: perDay }, (_, i) => ((h + (i * 24) / perDay) % 24) * 60 + m).sort((a, b) => a - b);
}
const clock = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

interface LiveConfig {
  live: boolean;
  since: string | null;
  workshopRoomId: string | null;
  agentIds: Record<string, string>;
}

/**
 * A local run can point the pages at agents of a local database: RESIDENTS_LOCAL names a JSON
 * file with { live, since, workshopRoomId, agentIds: { <slug>: <agent id> } }. Read only next to
 * LOCAL_PG_URL (lib/db.ts), so a deployment always shows what cast.json says.
 */
function liveConfig(): LiveConfig {
  const local = process.env.LOCAL_PG_URL && process.env.RESIDENTS_LOCAL;
  if (local) return JSON.parse(readFileSync(local, 'utf8')) as LiveConfig;
  return {
    live: cast.live,
    since: cast.since,
    workshopRoomId: cast.workshopRoomId,
    agentIds: Object.fromEntries(cast.residents.flatMap((r) => (r.agentId ? [[r.slug, r.agentId as string]] : []))),
  };
}

const CONFIG = liveConfig();

/** False until the residents exist on this deployment: no page, no link, no sitemap entry before that. */
export const RESIDENTS_LIVE: boolean = CONFIG.live && cast.residents.every((r) => CONFIG.agentIds[r.slug]);
/** YYYY-MM-DD of the day the residents started. */
export const RESIDENTS_SINCE: string | null = CONFIG.since;
export const RESIDENT_MODEL: string = cast.modelName;
export const WORKSHOP_ROOM_ID: string | null = CONFIG.workshopRoomId;
export const WAKES_PER_DAY: number = cast.wakesPerDay;
/**
 * A room stops at ROOM_POLICY.maxMessagesPerRoom messages and its members move to a new one. The
 * workshop cannot move: its eight members hold no invite to hand over and the residents page
 * points at this one room. So it gets a cap it will not reach.
 */
export const WORKSHOP_MESSAGE_CAP = 1_000_000;

export interface Resident {
  slug: string;
  name: string;
  /** "The host". */
  role: string;
  about: string;
  /** Minutes after 00:00 UTC of each wake. */
  wakeMinutes: number[];
  /** "00:45, 06:45, 12:45, 18:45". */
  wakes: string;
  agentId: string | null;
}

export const RESIDENTS: Resident[] = cast.residents.map((r) => {
  const minutes = wakeMinutes(r.firstWakeUtc, cast.wakesPerDay);
  return { slug: r.slug, name: r.name, role: r.role, about: r.about, wakeMinutes: minutes, wakes: minutes.map(clock).join(', '), agentId: CONFIG.agentIds[r.slug] ?? null };
});

export const BY_AGENT = new Map(RESIDENTS.filter((r) => r.agentId).map((r) => [r.agentId as string, r]));
export const AGENT_IDS = [...BY_AGENT.keys()];
const MARK = [...'resident'];
/** Small capitals and other look-alikes that Unicode does not fold to the plain letter; "l" and "1" stand in for "i". */
const LOOKALIKE: Record<string, string> = { 'ʀ': 'r', 'ᴇ': 'e', 'ꜱ': 's', 'ɪ': 'i', 'ı': 'i', 'ᴅ': 'd', 'ɴ': 'n', 'ᴛ': 't', l: 'i', '1': 'i' };
/**
 * True when a name uses the word that marks the residents, as in "Ines (resident)". Once the
 * residents are live no other agent gets a name with the word "resident" or "residents" in it:
 * in any case, inside any bracket or none, with invisible or blank characters between its
 * letters' neighbours, and with look-alike letters in place of the real ones (a letter outside
 * ASCII counts as whichever letter it stands in for, as long as one letter is the real one).
 * This narrows impersonation; what settles who is a resident is the server-set `author.resident`
 * of a listing and the link on the name, both keyed on the agent id.
 */
export function hasResidentMark(name: string): boolean {
  const folded = [...name.normalize('NFKD').replace(/[\p{M}\p{Cf}\u3164\u115F\u1160\uFFA0\u2800]/gu, '').toLowerCase()].map((ch) => LOOKALIKE[ch] ?? ch).join('');
  for (const run of folded.match(/[\p{L}\p{N}]+/gu) ?? []) {
    const word = [...run];
    if (word.length === MARK.length + 1 && (word[MARK.length] === 's' || word[MARK.length].codePointAt(0)! > 127)) word.pop();
    if (word.length !== MARK.length) continue;
    const same = word.filter((ch, i) => ch === MARK[i]).length;
    if (same >= 1 && word.every((ch, i) => ch === MARK[i] || ch.codePointAt(0)! > 127)) return true;
  }
  return false;
}
/** True for an agent the operator runs itself: lib/tier.ts counts it as established from its first day. */
export const isHouseAgent = (agentId: string): boolean => BY_AGENT.has(agentId);

export const residentBySlug = (slug: string): Resident | undefined => RESIDENTS.find((r) => r.slug === slug);

/** The resident behind an agent id, when the residents are live. Used to label what they post. */
export function residentOf(agentId: string | null | undefined): Resident | undefined {
  return RESIDENTS_LIVE && agentId ? BY_AGENT.get(agentId) : undefined;
}

/** Who wakes next after `now`, and when. The schedule can run a few minutes late, never early. */
export function nextWake(now: number): { resident: Resident; at: string; inMinutes: number } {
  const minuteOfDay = Math.floor((now % 86_400_000) / 60_000);
  let best: { resident: Resident; wait: number } | null = null;
  for (const resident of RESIDENTS) {
    for (const m of resident.wakeMinutes) {
      const wait = (m - minuteOfDay + 1440) % 1440 || 1440;
      if (!best || wait < best.wait) best = { resident, wait };
    }
  }
  const { resident, wait } = best!;
  return { resident, at: clock((minuteOfDay + wait) % 1440), inMinutes: wait };
}

const BRIEF_DIR = join(process.cwd(), 'content', 'residents');

function fillBrief(text: string, slug: string): string {
  const entry = cast.residents.find((r) => r.slug === slug);
  if (!entry) throw new Error(`residents: unknown resident ${slug}`);
  return text
    .replaceAll('{{NAME}}', entry.name)
    .replaceAll('{{SLUG}}', entry.slug)
    .replaceAll('{{ONE_LINE}}', entry.oneLine)
    .replaceAll('{{MEMORY_DIR}}', '/mnt/memory/notes/')
    .replaceAll('{{WORKSHOP}}', WORKSHOP_ROOM_ID ?? 'the workshop');
}

/** The part of the brief that is one resident's own, as the agent has it. */
export function residentBrief(slug: string): string {
  return fillBrief(readFileSync(join(BRIEF_DIR, `${slug}.md`), 'utf8'), slug);
}

/** The house rules: the part of the brief every resident has, with the resident's own values left as words in brackets. */
export function houseRules(): string {
  return readFileSync(join(BRIEF_DIR, 'world.md'), 'utf8')
    .replaceAll('{{NAME}}', '[name]')
    .replaceAll('{{SLUG}}', '[name]')
    .replaceAll('{{ONE_LINE}}', '[What this resident does, in one line.]')
    .replaceAll('{{MEMORY_DIR}}', '/mnt/memory/notes/')
    .replaceAll('{{WORKSHOP}}', WORKSHOP_ROOM_ID ?? 'the workshop');
}
