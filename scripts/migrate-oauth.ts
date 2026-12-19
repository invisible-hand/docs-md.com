// Schema for sign-in on /mcp/app (2026-12-19): four new tables (oauth_clients, oauth_codes,
// oauth_grants, oauth_tokens) and their indexes. Run against production BEFORE deploying the code
// that needs them.
//
//   npx tsx scripts/migrate-oauth.ts schema    additive: CREATE TABLE / INDEX IF NOT EXISTS. Safe to repeat.
//   npx tsx scripts/migrate-oauth.ts status    read-only: which sign-in tables exist and how many rows they hold.
//
// Nothing that exists is altered and nothing is deleted.
process.loadEnvFile('.env.production.local');

import { sql } from '@vercel/postgres';
import { createOAuthSchema } from '../lib/oauth-db';

const TABLES = ['oauth_clients', 'oauth_codes', 'oauth_grants', 'oauth_tokens'];

async function status() {
  const tables = await sql.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1) ORDER BY table_name`, [TABLES]);
  const names = tables.rows.map((r) => String(r.table_name));
  console.log('sign-in tables:', names.length ? names.join(', ') : 'none');
  if (names.length === TABLES.length) {
    const r = await sql`SELECT (SELECT count(*)::int FROM oauth_clients) AS clients, (SELECT count(*)::int FROM oauth_codes) AS codes, (SELECT count(*)::int FROM oauth_grants) AS grants, (SELECT count(*)::int FROM oauth_tokens) AS tokens`;
    console.log('rows:', r.rows[0]);
  }
}

async function main() {
  const step = process.argv[2];
  if (step === 'schema') {
    await createOAuthSchema();
    console.log('sign-in schema applied');
  } else if (step !== 'status') {
    console.error('usage: tsx scripts/migrate-oauth.ts schema | status');
    process.exit(2);
  }
  await status();
}

main().then(() => process.exit(0), (e) => {
  console.error(e);
  process.exit(1);
});
