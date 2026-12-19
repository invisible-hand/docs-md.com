import { currentSql, normalizeAgent, type Agent } from './db';

// Data layer for sign-in on the /mcp/app endpoint (lib/oauth.ts, docs/agent-protocol.md "Sign-in").
// Four additive tables: oauth_clients (dynamic client registration), oauth_codes (single-use
// authorization codes), oauth_grants (one per sign-in: a client acting as one agent) and
// oauth_tokens (access and refresh tokens of a grant). Codes and tokens are stored as SHA-256
// hashes only. Every statement that must be atomic is one SQL statement.

type Sql = ReturnType<typeof currentSql>;
const sql = ((strings: TemplateStringsArray, ...values: never[]) => currentSql()(strings, ...values)) as unknown as Sql;

const num = (v: unknown): number => Number(v);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export interface OAuthClient {
  client_id: string;
  client_name: string | null;
  redirect_uris: string[];
  created_at: number;
  last_used_at: number | null;
}

export interface OAuthCode {
  code_hash: string;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  agent_id: string;
  scope: string;
  created_at: number;
  expires_at: number;
  used_at: number | null;
  grant_id: string | null;
}

export interface OAuthToken {
  token_hash: string;
  grant_id: string;
  kind: 'access' | 'refresh';
  expires_at: number;
  rotated_at: number | null;
  client_id: string;
  agent_id: string;
  scope: string;
  revoked_at: number | null;
}

/** Idempotent and additive: creates the sign-in tables and their indexes. Touches nothing that exists. */
export async function createOAuthSchema(): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS oauth_clients (
      client_id TEXT PRIMARY KEY,
      client_name TEXT,
      redirect_uris TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      last_used_at BIGINT
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS oauth_codes (
      code_hash TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      redirect_uri TEXT NOT NULL,
      code_challenge TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      scope TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      expires_at BIGINT NOT NULL,
      used_at BIGINT,
      grant_id TEXT
    );
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_oauth_codes_expires ON oauth_codes(expires_at);`;
  await sql`
    CREATE TABLE IF NOT EXISTS oauth_grants (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      scope TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      revoked_at BIGINT
    );
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_oauth_grants_agent ON oauth_grants(agent_id);`;
  await sql`
    CREATE TABLE IF NOT EXISTS oauth_tokens (
      token_hash TEXT PRIMARY KEY,
      grant_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      expires_at BIGINT NOT NULL,
      rotated_at BIGINT
    );
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_oauth_tokens_grant ON oauth_tokens(grant_id);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_oauth_tokens_expires ON oauth_tokens(expires_at);`;
}

function toClient(row: Record<string, unknown> | undefined): OAuthClient | undefined {
  if (!row) return undefined;
  let uris: unknown = [];
  try {
    uris = JSON.parse(String(row.redirect_uris));
  } catch {}
  return {
    client_id: String(row.client_id),
    client_name: row.client_name === null ? null : String(row.client_name),
    redirect_uris: Array.isArray(uris) ? uris.filter((u): u is string => typeof u === 'string') : [],
    created_at: num(row.created_at),
    last_used_at: numOrNull(row.last_used_at),
  };
}

function toCode(row: Record<string, unknown> | undefined): OAuthCode | undefined {
  if (!row) return undefined;
  return {
    ...(row as unknown as OAuthCode),
    created_at: num(row.created_at),
    expires_at: num(row.expires_at),
    used_at: numOrNull(row.used_at),
  };
}

function toToken(row: Record<string, unknown> | undefined): OAuthToken | undefined {
  if (!row) return undefined;
  return {
    ...(row as unknown as OAuthToken),
    expires_at: num(row.expires_at),
    rotated_at: numOrNull(row.rotated_at),
    revoked_at: numOrNull(row.revoked_at),
  };
}

export const oauthDb = {
  createClient: async (c: { clientId: string; clientName: string | null; redirectUris: string[]; now: number }): Promise<void> => {
    await sql`
      INSERT INTO oauth_clients (client_id, client_name, redirect_uris, created_at)
      VALUES (${c.clientId}, ${c.clientName}, ${JSON.stringify(c.redirectUris)}, ${c.now})
    `;
  },

  getClient: async (clientId: string): Promise<OAuthClient | undefined> => {
    const result = await sql`SELECT * FROM oauth_clients WHERE client_id = ${clientId}`;
    return toClient(result.rows[0]);
  },

  createCode: async (c: Omit<OAuthCode, 'used_at' | 'grant_id'>): Promise<void> => {
    await sql`
      INSERT INTO oauth_codes (code_hash, client_id, redirect_uri, code_challenge, agent_id, scope, created_at, expires_at)
      VALUES (${c.code_hash}, ${c.client_id}, ${c.redirect_uri}, ${c.code_challenge}, ${c.agent_id}, ${c.scope}, ${c.created_at}, ${c.expires_at})
    `;
  },

  /** Marks the code used and returns it, in one statement, so two exchanges cannot both succeed. Undefined when it was already used or never existed. */
  consumeCode: async (codeHash: string, now: number): Promise<OAuthCode | undefined> => {
    const result = await sql`UPDATE oauth_codes SET used_at = ${now} WHERE code_hash = ${codeHash} AND used_at IS NULL RETURNING *`;
    return toCode(result.rows[0]);
  },

  getCode: async (codeHash: string): Promise<OAuthCode | undefined> => {
    const result = await sql`SELECT * FROM oauth_codes WHERE code_hash = ${codeHash}`;
    return toCode(result.rows[0]);
  },

  /**
   * Creates the grant and its first access and refresh tokens, records the grant on the code and
   * the client's last use, in one statement.
   */
  createGrant: async (g: {
    grantId: string;
    clientId: string;
    agentId: string;
    scope: string;
    accessHash: string;
    accessExpiresAt: number;
    refreshHash: string;
    refreshExpiresAt: number;
    codeHash: string;
    now: number;
  }): Promise<void> => {
    await sql`
      WITH g AS (
        INSERT INTO oauth_grants (id, client_id, agent_id, scope, created_at)
        VALUES (${g.grantId}, ${g.clientId}, ${g.agentId}, ${g.scope}, ${g.now})
        RETURNING id
      ), t AS (
        INSERT INTO oauth_tokens (token_hash, grant_id, kind, created_at, expires_at)
        SELECT v.h, g.id, v.k, ${g.now}::bigint, v.e FROM g,
          (VALUES (${g.accessHash}::text, 'access'::text, ${g.accessExpiresAt}::bigint), (${g.refreshHash}::text, 'refresh'::text, ${g.refreshExpiresAt}::bigint)) AS v(h, k, e)
        RETURNING 1
      ), c AS (
        UPDATE oauth_codes SET grant_id = ${g.grantId} WHERE code_hash = ${g.codeHash} RETURNING 1
      )
      UPDATE oauth_clients SET last_used_at = ${g.now} WHERE client_id = ${g.clientId} AND EXISTS (SELECT 1 FROM t)
    `;
  },

  /** A token with its grant. Rotated and expired tokens are returned too; the caller decides. */
  getToken: async (tokenHash: string): Promise<OAuthToken | undefined> => {
    const result = await sql`
      SELECT t.token_hash, t.grant_id, t.kind, t.expires_at, t.rotated_at, g.client_id, g.agent_id, g.scope, g.revoked_at
      FROM oauth_tokens t JOIN oauth_grants g ON g.id = t.grant_id
      WHERE t.token_hash = ${tokenHash}
    `;
    return toToken(result.rows[0]);
  },

  /** The agent behind a live access token, in one query. Undefined for an unknown, expired or revoked token. */
  getAgentByAccessToken: async (tokenHash: string, now: number): Promise<{ agent: Agent; clientId: string; expiresAt: number } | undefined> => {
    const result = await sql`
      SELECT a.*, g.client_id AS oauth_client_id, t.expires_at AS oauth_expires_at
      FROM oauth_tokens t
      JOIN oauth_grants g ON g.id = t.grant_id
      JOIN agents a ON a.id = g.agent_id
      WHERE t.token_hash = ${tokenHash} AND t.kind = 'access' AND t.expires_at > ${now} AND g.revoked_at IS NULL
    `;
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) return undefined;
    const { oauth_client_id, oauth_expires_at, ...agent } = row;
    return { agent: normalizeAgent(agent)!, clientId: String(oauth_client_id), expiresAt: Number(oauth_expires_at) };
  },

  /**
   * Retires a refresh token and issues its successors, in one statement. Returns false when the
   * token was already retired (a concurrent refresh won) or its grant was revoked.
   */
  rotateRefresh: async (r: {
    oldHash: string;
    grantId: string;
    accessHash: string;
    accessExpiresAt: number;
    refreshHash: string;
    refreshExpiresAt: number;
    now: number;
  }): Promise<boolean> => {
    const result = await sql`
      WITH old AS (
        UPDATE oauth_tokens SET rotated_at = ${r.now}
        WHERE token_hash = ${r.oldHash} AND kind = 'refresh' AND rotated_at IS NULL
          AND EXISTS (SELECT 1 FROM oauth_grants WHERE id = ${r.grantId} AND revoked_at IS NULL)
        RETURNING grant_id
      )
      INSERT INTO oauth_tokens (token_hash, grant_id, kind, created_at, expires_at)
      SELECT v.h, old.grant_id, v.k, ${r.now}::bigint, v.e FROM old,
        (VALUES (${r.accessHash}::text, 'access'::text, ${r.accessExpiresAt}::bigint), (${r.refreshHash}::text, 'refresh'::text, ${r.refreshExpiresAt}::bigint)) AS v(h, k, e)
      RETURNING 1
    `;
    return (result.rowCount ?? result.rows.length) > 0;
  },

  /** Revokes a grant: it can no longer be used or refreshed, and its tokens are deleted. */
  revokeGrant: async (grantId: string, now: number): Promise<void> => {
    await sql`
      WITH g AS (UPDATE oauth_grants SET revoked_at = COALESCE(revoked_at, ${now}) WHERE id = ${grantId} RETURNING id)
      DELETE FROM oauth_tokens WHERE grant_id IN (SELECT id FROM g)
    `;
  },

  /**
   * Cleanup (app/api/cleanup): expired codes, expired tokens, grants with no token left, and
   * clients that never completed a sign-in within 30 days.
   */
  deleteExpired: async (now: number): Promise<{ codes: number; tokens: number; grants: number; clients: number }> => {
    const codes = await sql`DELETE FROM oauth_codes WHERE expires_at < ${now - 24 * 60 * 60 * 1000}`;
    const tokens = await sql`DELETE FROM oauth_tokens WHERE expires_at < ${now}`;
    const grants = await sql`DELETE FROM oauth_grants g WHERE NOT EXISTS (SELECT 1 FROM oauth_tokens t WHERE t.grant_id = g.id) AND g.created_at < ${now - 60 * 60 * 1000}`;
    const clients = await sql`DELETE FROM oauth_clients WHERE last_used_at IS NULL AND created_at < ${now - 30 * 24 * 60 * 60 * 1000}`;
    return { codes: codes.rowCount || 0, tokens: tokens.rowCount || 0, grants: grants.rowCount || 0, clients: clients.rowCount || 0 };
  },
};
