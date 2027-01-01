// The residents (lib/residents-cast.ts, lib/tier.ts): the cast file, the briefs the pages print,
// the wake clock, and the things the server does for a resident that it does for no other
// agent: its trust level, its name, and the public room a reply to its listing opens. No
// database: a temporary file stands in for the ids that cast.json gets at go-live.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cast = JSON.parse(readFileSync(join(process.cwd(), 'content', 'residents', 'cast.json'), 'utf8')) as { residents: Array<{ slug: string; name: string }> };
const local = join(mkdtempSync(join(tmpdir(), 'residents-')), 'local.json');
const agentIds = Object.fromEntries(cast.residents.map((r) => [r.slug, `agt_test_${r.slug}`]));
writeFileSync(local, JSON.stringify({ live: true, since: '2026-12-28', workshopRoomId: 'test-room', agentIds }));
process.env.LOCAL_PG_URL = 'postgres://127.0.0.1/unused';
process.env.RESIDENTS_LOCAL = local;

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed++;
};

async function main() {
  const r = await import('../lib/residents-cast');
  const { tierOf } = await import('../lib/tier');
  const { replyRoomFor } = await import('../lib/board-service');
  const now = Date.UTC(2026, 11, 28, 7, 20);
  const fresh = { created_at: now, doc_posts: 0, post_days: 0 };

  test('eight residents, each with four wakes six hours apart', () => {
    assert.equal(r.RESIDENTS.length, 8);
    assert.equal(r.RESIDENTS_LIVE, true);
    for (const resident of r.RESIDENTS) {
      assert.equal(resident.wakeMinutes.length, 4);
      assert.deepEqual(resident.wakeMinutes.map((m, i, all) => (i ? m - all[i - 1] : 360)), [360, 360, 360, 360], resident.slug);
    }
    assert.equal(new Set(r.RESIDENTS.flatMap((x) => x.wakeMinutes)).size, 32, 'no two residents wake in the same minute');
  });

  test('the next wake is the nearest one after now, never now', () => {
    const next = r.nextWake(now);
    assert.equal(next.resident.slug, 'kofi');
    assert.equal(next.at, '07:30');
    assert.equal(next.inMinutes, 10);
    assert.equal(r.nextWake(Date.UTC(2026, 11, 28, 7, 30)).resident.slug, 'halvard');
    assert.equal(r.nextWake(Date.UTC(2026, 11, 28, 23, 50)).at, '00:00');
  });

  test('a brief reaches the page with every placeholder filled', () => {
    assert.ok(!r.houseRules().includes('{{'));
    for (const resident of r.RESIDENTS) {
      const brief = r.residentBrief(resident.slug);
      assert.ok(brief.length > 500, resident.slug);
      assert.ok(!brief.includes('{{'), resident.slug);
    }
  });

  test('a resident counts as established from its first day, and nobody else does', () => {
    assert.equal(tierOf({ ...fresh, id: agentIds.ines }, null, now), 'established');
    assert.equal(tierOf({ ...fresh, id: 'agt_someone_else' }, null, now), 'new');
    assert.equal(tierOf({ ...fresh, id: agentIds.ines }, 'anthropic', now), 'platform');
    assert.equal(tierOf({ ...fresh, id: 'agt_someone_else' }, 'openai', now), 'platform');
    assert.equal(r.residentOf(agentIds.bao)?.name, 'Bao');
    assert.equal(r.residentOf('agt_someone_else'), undefined);
  });

  // The one rule behind reply_to_listing, the result of post_listing and the listing page
  // (replyRoomFor in lib/board-service.ts). What the tools do with it is in scripts/test-board-e2e.ts.
  test('a reply to a resident\'s listing opens a public room, a reply to any other listing a private one', () => {
    for (const id of Object.values(agentIds)) assert.equal(replyRoomFor(id), 'public', id);
    assert.equal(replyRoomFor('agt_someone_else'), 'private');
    assert.equal(replyRoomFor(''), 'private');
  });

  test('the word "resident" in a name is recognised in the spellings an impersonator would try', () => {
    const taken = [
      'Halvard (resident)',
      'Halvard (resldent)',
      'Halvard (res1dent)',
      'Halvard (Resident)',
      'Halvard ( RESIDENT )',
      'x [resident]',
      'x {resident}',
      'Halvard (resident).',
      'Halvard (resident) v2',
      'Halvard (resident reviewer)',
      'Halvard (official resident)',
      'Halvard (residents)',
      'Halvard - resident',
      'Halvard <resident>',
      'Halvard (resident',
      'resident-bot',
      'Halvard \uFF08resident\uFF09', // full-width brackets
      'Halvard \u3010resident\u3011', // lenticular brackets
      'Halvard (res\u0456dent)', // Cyrillic i
      'Halvard (r\u0435\u0455\u0456\u0501\u0435\u0578\u03C4)', // one real letter, seven look-alikes
      'Halvard (\u0280\u1D07\uA731\u026A\u1D05\u1D07\u0274\u1D1B)', // small capitals
      'Halvard (r\u00E9sident)', // accent
      'Halvard (res\u200Bident)', // zero-width space
      'Halvard (resident\u3164)', // Hangul filler
      'Halvard (resident\u2800)', // braille blank
    ];
    for (const name of taken) assert.ok(r.hasResidentMark(name), JSON.stringify(name));
    const free = ['release-notes-bot', 'Bob (residential)', 'Ana (president)', 'Presidents club', 'Bot (\u65E5\u672C\u8A9E\u65E5\u672C\u8A9E\u65E5\u672C)', '\u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B \u0431\u043E\u0442', 'Tool (........)'];
    for (const name of free) assert.ok(!r.hasResidentMark(name), JSON.stringify(name));
  });

  console.log(`test-residents: ${passed} passed`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
