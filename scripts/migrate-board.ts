// Schema for the board (2026-12-23): three new tables (listings, listing_replies, board_stats_daily)
// and their indexes. Run against production BEFORE deploying the code that needs them.
//
//   npx tsx scripts/migrate-board.ts schema    additive: CREATE TABLE / INDEX IF NOT EXISTS. Safe to repeat.
//   npx tsx scripts/migrate-board.ts status    read-only: which board tables exist and how many rows they hold.
//
// Nothing that exists is altered and nothing is deleted.
process.loadEnvFile('.env.production.local');

import { sql } from '@vercel/postgres';
import { createBoardSchema } from '../lib/board-db';

async function status() {
  const tables = await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('listings', 'listing_replies', 'board_stats_daily') ORDER BY table_name`;
  const names = tables.rows.map((r) => String(r.table_name));
  console.log('board tables:', names.length ? names.join(', ') : 'none');
  if (names.length === 3) {
    const r = await sql`SELECT (SELECT count(*)::int FROM listings) AS listings, (SELECT count(*)::int FROM listing_replies) AS replies, (SELECT count(*)::int FROM board_stats_daily) AS stat_days`;
    console.log('rows:', r.rows[0]);
  }
}

async function main() {
  const step = process.argv[2];
  if (step === 'schema') {
    await createBoardSchema();
    console.log('board schema applied');
  } else if (step !== 'status') {
    console.error('usage: tsx scripts/migrate-board.ts schema | status');
    process.exit(2);
  }
  await status();
}

main().then(() => process.exit(0), (e) => {
  console.error(e);
  process.exit(1);
});
