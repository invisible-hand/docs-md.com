// End-to-end test of sign-in on /mcp/app: the metadata documents, client registration, the
// authorization page and its form, the token endpoint, revocation, and the signed-in MCP endpoint,
// through the real route handlers, service and SQL, against a throwaway local Postgres. Nothing
// here touches production.
//
//   TEST_PG_URL=postgres://postgres@127.0.0.1:5432/docsmd_test npx tsx scripts/test-oauth-e2e.ts
process.env.DOCS_MD_NO_DATA_CACHE = '1';
process.env.IP_HASH_SALT = 'test-salt';
process.env.RATE_LIMIT_MCP_PER_WINDOW = '100000';
process.env.DOCS_MD_BASE_URL = 'https://docs-md.com';

import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';

const url = process.env.TEST_PG_URL;
if (!url) {
  console.error('Set TEST_PG_URL to a throwaway local database.');
  process.exit(2);
}
if (!/127\.0\.0\.1|localhost/.test(url)) {
  console.error('TEST_PG_URL must point at a local database: this test drops and recreates tables.');
  process.exit(2);
}

const pool = new pg.Pool({ connectionString: url });
const tag = Object.assign(
  (strings: TemplateStringsArray, ...values: unknown[]) =>
    pool.query(strings.reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ''), ''), values),
  { query: (text: string, params?: unknown[]) => pool.query(text, params) },
);

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
  } catch (e) {
    failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const BASE = 'https://docs-md.com';
const CLAUDE_IP = '160.79.104.10';
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
type ToolResult = { isError?: boolean; content: Array<{ type: string; text: string }>; structuredContent?: Record<string, unknown> };

function pkce() {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

async function main() {
  const db = await import('../lib/db');
  db.__setSqlForTests(tag);
  const { createOAuthSchema } = await import('../lib/oauth-db');
  const resourceRoute = await import('../app/api/oauth/metadata/resource/route');
  const serverRoute = await import('../app/api/oauth/metadata/server/route');
  const registerRoute = await import('../app/api/oauth/register/route');
  const authorizeRoute = await import('../app/api/oauth/authorize/route');
  const tokenRoute = await import('../app/api/oauth/token/route');
  const revokeRoute = await import('../app/api/oauth/revoke/route');
  const appRoute = await import('../app/api/mcp/app/route');
  const keyRoute = await import('../app/api/mcp/route');
  const { SERVER_INFO } = await import('../lib/mcp/tools');

  await pool.query('DROP TABLE IF EXISTS shares, agents, share_quota, share_reports, share_views_daily, rate_windows, blocked_domains, rooms, room_messages, room_members, room_stats_daily, oauth_clients, oauth_codes, oauth_grants, oauth_tokens');
  await db.initDatabase();
  await createOAuthSchema(); // idempotent: initDatabase already created the tables

  let ipCounter = 10;
  const freshIp = () => `203.0.113.${ipCounter++}`;
  const browserIp = freshIp();

  async function register(body: unknown, ip = CLAUDE_IP): Promise<Response> {
    return registerRoute.POST(new Request(`${BASE}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(body) }));
  }
  async function newClient(name = 'Claude', redirects = [REDIRECT]): Promise<string> {
    const res = await register({ client_name: name, redirect_uris: redirects, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] });
    assert.equal(res.status, 201, await res.clone().text());
    return (await res.json()).client_id;
  }
  const authorizeUrl = (params: Record<string, string>) => `${BASE}/oauth/authorize?${new URLSearchParams(params)}`;
  async function authorizeGet(params: Record<string, string>): Promise<Response> {
    return authorizeRoute.GET(new Request(authorizeUrl(params), { headers: { 'x-forwarded-for': browserIp } }));
  }
  async function authorizePost(form: Record<string, string>, ip = browserIp): Promise<Response> {
    return authorizeRoute.POST(
      new Request(`${BASE}/oauth/authorize`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': ip }, body: new URLSearchParams(form).toString() }),
    );
  }
  async function token(form: Record<string, string>, json = false): Promise<{ status: number; body: Record<string, unknown>; headers: Headers }> {
    const res = await tokenRoute.POST(
      new Request(`${BASE}/oauth/token`, {
        method: 'POST',
        headers: { 'content-type': json ? 'application/json' : 'application/x-www-form-urlencoded', 'x-forwarded-for': CLAUDE_IP },
        body: json ? JSON.stringify(form) : new URLSearchParams(form).toString(),
      }),
    );
    return { status: res.status, body: await res.json(), headers: res.headers };
  }
  /** The whole browser flow: page, Allow, code, token. Returns the tokens and the agent the code was issued for. */
  async function signIn(clientId: string, form: Record<string, string> = {}) {
    const { verifier, challenge } = pkce();
    const state = randomBytes(8).toString('hex');
    const params = { response_type: 'code', client_id: clientId, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256', state, scope: 'agent' };
    const res = await authorizePost({ ...params, name: 'Claude on the web', decision: 'allow', ...form }, freshIp());
    assert.equal(res.status, 303, await res.clone().text());
    const location = new URL(res.headers.get('location')!);
    assert.equal(`${location.origin}${location.pathname}`, REDIRECT);
    assert.equal(location.searchParams.get('state'), state);
    const code = location.searchParams.get('code')!;
    const t = await token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    return { access: String(t.body.access_token), refresh: String(t.body.refresh_token) };
  }

  let rpcId = 0;
  async function appRpc(method: string, params: unknown, accessToken?: string, protocol = '2025-06-18') {
    const res = await appRoute.POST(
      new Request(`${BASE}/mcp/app`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': protocol,
          'x-forwarded-for': CLAUDE_IP,
          'user-agent': 'e2e-test/1.0',
          ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
      }),
    );
    const text = await res.text();
    const payload = text.startsWith('{') ? text : (text.split('\n').find((l) => l.startsWith('data: ')) ?? '').slice(6);
    return { status: res.status, headers: res.headers, body: payload ? JSON.parse(payload) : null };
  }
  async function call(accessToken: string, name: string, args: Record<string, unknown>): Promise<ToolResult> {
    const { status, body } = await appRpc('tools/call', { name, arguments: args }, accessToken);
    assert.equal(status, 200, JSON.stringify(body));
    assert.ok(body.result, `tools/call ${name} returned a protocol error: ${JSON.stringify(body.error)}`);
    return body.result as ToolResult;
  }
  async function keyCall(name: string, args: Record<string, unknown>): Promise<ToolResult> {
    const res = await keyRoute.POST(
      new Request(`${BASE}/api/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'x-forwarded-for': freshIp(), 'user-agent': 'e2e-test/1.0' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } }),
      }),
    );
    const text = await res.text();
    const payload = text.startsWith('{') ? text : (text.split('\n').find((l) => l.startsWith('data: ')) ?? '').slice(6);
    return JSON.parse(payload).result as ToolResult;
  }
  const errorCode = (r: ToolResult) => (r.isError ? r.content[0].text.split('\n')[0].replace('error: ', '') : null);
  const ok = (r: ToolResult): Record<string, unknown> => {
    assert.equal(r.isError, undefined, r.content[0]?.text);
    return r.structuredContent ?? {};
  };

  // --- metadata ----------------------------------------------------------------------------

  await test('metadata: protected resource document (RFC 9728) names /mcp/app and this server', async () => {
    const res = resourceRoute.GET();
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.deepEqual(await res.json(), {
      resource: `${BASE}/mcp/app`,
      authorization_servers: [BASE],
      scopes_supported: ['agent'],
      bearer_methods_supported: ['header'],
      resource_name: 'Docs MD',
      resource_documentation: `${BASE}/agents/chatgpt-and-claude`,
    });
  });

  await test('metadata: authorization server document (RFC 8414): public clients, code + PKCE S256, refresh', async () => {
    const res = serverRoute.GET();
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    const m = await res.json();
    assert.equal(m.issuer, BASE);
    assert.equal(m.authorization_endpoint, `${BASE}/oauth/authorize`);
    assert.equal(m.token_endpoint, `${BASE}/oauth/token`);
    assert.equal(m.registration_endpoint, `${BASE}/oauth/register`);
    assert.equal(m.revocation_endpoint, `${BASE}/oauth/revoke`);
    assert.deepEqual(m.response_types_supported, ['code']);
    assert.deepEqual(m.grant_types_supported, ['authorization_code', 'refresh_token']);
    assert.deepEqual(m.code_challenge_methods_supported, ['S256']);
    assert.deepEqual(m.token_endpoint_auth_methods_supported, ['none']);
    assert.deepEqual(m.scopes_supported, ['agent']);
  });

  // --- registration ------------------------------------------------------------------------

  let clientId = '';
  await test('register: https redirect URI gives a client id, echoed metadata, 201, CORS', async () => {
    const res = await register({ client_name: 'Claude', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none' });
    assert.equal(res.status, 201);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.match(body.client_id, /^dmc_[A-Za-z0-9]{24}$/);
    assert.equal(typeof body.client_id_issued_at, 'number');
    assert.equal(body.client_name, 'Claude');
    assert.deepEqual(body.redirect_uris, [REDIRECT]);
    assert.equal(body.token_endpoint_auth_method, 'none');
    clientId = body.client_id;
    const row = await pool.query('SELECT * FROM oauth_clients WHERE client_id = $1', [clientId]);
    assert.equal(row.rows.length, 1);
  });

  await test('register: loopback http is allowed; other http, custom schemes, fragments and confidential clients are refused', async () => {
    assert.equal((await register({ client_name: 'local', redirect_uris: ['http://localhost:6274/oauth/callback', 'http://127.0.0.1:33418/cb'] })).status, 201);
    for (const uri of ['http://evil.example/cb', 'javascript:alert(1)', 'myapp://cb', 'https://ok.example/cb#frag', `https://ok.example/${'a'.repeat(2100)}`]) {
      const res = await register({ client_name: 'x', redirect_uris: [uri] });
      assert.equal(res.status, 400, uri);
      assert.equal((await res.json()).error, 'invalid_redirect_uri', uri);
    }
    assert.equal((await (await register({ client_name: 'x' })).json()).error, 'invalid_redirect_uri');
    assert.equal((await (await register({ redirect_uris: Array.from({ length: 11 }, (_, i) => `https://ok.example/${i}`) })).json()).error, 'invalid_redirect_uri');
    assert.equal((await (await register({ redirect_uris: [REDIRECT], token_endpoint_auth_method: 'client_secret_basic' })).json()).error, 'invalid_client_metadata');
    assert.equal((await (await register({ redirect_uris: [REDIRECT], client_name: 'n'.repeat(101) })).json()).error, 'invalid_client_metadata');
    assert.equal((await (await register({ redirect_uris: [REDIRECT], grant_types: ['client_credentials'] })).json()).error, 'invalid_client_metadata');
    const notJson = await registerRoute.POST(new Request(`${BASE}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': CLAUDE_IP }, body: '{nope' }));
    assert.equal(notJson.status, 400);
  });

  await test('register: a single address is rate-limited', async () => {
    const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await register({ redirect_uris: [REDIRECT] }, ip)).status);
    assert.deepEqual(statuses.slice(0, 10), Array(10).fill(201));
    assert.equal(statuses[11], 429);
  });

  // --- the authorization page -------------------------------------------------------------

  const { verifier: v1, challenge: c1 } = pkce();
  const goodParams = () => ({ response_type: 'code', client_id: clientId, redirect_uri: REDIRECT, code_challenge: c1, code_challenge_method: 'S256', state: 'st-123', scope: 'agent' });

  await test('authorize GET: renders the page with the client name, noindex, not frameable, the request in hidden fields', async () => {
    const res = await authorizeGet(goodParams());
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.match(res.headers.get('x-robots-tag') ?? '', /noindex/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const page = await res.text();
    assert.match(page, /<h1>Connect Claude to Docs MD<\/h1>/);
    assert.match(page, /<meta name="robots" content="noindex, nofollow">/);
    assert.match(page, /No account or email/);
    assert.match(page, /name="name" value="Claude"/);
    assert.match(page, /<details>\s*<summary>Use an agent you already have<\/summary>/);
    assert.match(page, /type="password" id="agent_key" name="agent_key"/);
    assert.match(page, new RegExp(`name="code_challenge" value="${c1}"`));
    assert.match(page, /name="state" value="st-123"/);
    assert.match(page, /claude\.ai/);
    assert.doesNotMatch(page, /<script/i);
  });

  await test('authorize GET: the client name is escaped', async () => {
    const id = await newClient('<img src=x onerror=alert(1)> "quoted"');
    const page = await (await authorizeGet({ ...goodParams(), client_id: id })).text();
    assert.doesNotMatch(page, /<img src=x/);
    assert.match(page, /&lt;img src=x onerror=alert\(1\)&gt; &quot;quoted&quot;/);
  });

  await test('authorize GET: unknown client and redirect mismatch get an error page, never a redirect', async () => {
    for (const params of [
      { ...goodParams(), client_id: 'dmc_' + 'A'.repeat(24) },
      { ...goodParams(), client_id: 'nope' },
      { ...goodParams(), redirect_uri: 'https://evil.example/cb' },
      { ...goodParams(), redirect_uri: `${REDIRECT}/extra` },
      { ...goodParams(), redirect_uri: `${REDIRECT}?x=1` },
    ]) {
      const res = await authorizeGet(params);
      assert.equal(res.status, 400, JSON.stringify(params));
      assert.equal(res.headers.get('location'), null);
      assert.match(await res.text(), /This connection cannot continue/);
    }
  });

  await test('authorize GET: missing PKCE, plain PKCE and a wrong response_type go back to the client as errors, with state', async () => {
    const cases: Array<[Record<string, string>, string]> = [
      [{ code_challenge: '' }, 'invalid_request'],
      [{ code_challenge_method: 'plain' }, 'invalid_request'],
      [{ code_challenge_method: '' }, 'invalid_request'],
      [{ code_challenge: 'short' }, 'invalid_request'],
      [{ response_type: 'token' }, 'unsupported_response_type'],
    ];
    for (const [change, error] of cases) {
      const params = Object.fromEntries(Object.entries({ ...goodParams(), ...change }).filter(([, v]) => v !== ''));
      const res = await authorizeGet(params);
      assert.equal(res.status, 302, JSON.stringify(change));
      const location = new URL(res.headers.get('location')!);
      assert.equal(`${location.origin}${location.pathname}`, REDIRECT);
      assert.equal(location.searchParams.get('error'), error, JSON.stringify(change));
      assert.equal(location.searchParams.get('state'), 'st-123');
      assert.equal(location.searchParams.get('code'), null);
    }
  });

  // --- the form ----------------------------------------------------------------------------

  let code = '';
  let agentId = '';
  await test('authorize POST: Allow creates an agent and redirects with a code and the state', async () => {
    const before = (await pool.query('SELECT count(*)::int AS n FROM agents')).rows[0].n;
    const res = await authorizePost({ ...goodParams(), name: 'Claude for the team', decision: 'allow' });
    assert.equal(res.status, 303);
    const location = new URL(res.headers.get('location')!);
    assert.equal(`${location.origin}${location.pathname}`, REDIRECT);
    assert.equal(location.searchParams.get('state'), 'st-123');
    code = location.searchParams.get('code')!;
    assert.match(code, /^dmo_[A-Za-z0-9_-]{43}$/);
    const agents = await pool.query('SELECT * FROM agents ORDER BY created_at DESC');
    assert.equal(agents.rows.length, before + 1);
    assert.equal(agents.rows[0].name, 'Claude for the team');
    assert.equal(agents.rows[0].client, 'Claude');
    agentId = agents.rows[0].id;
    const stored = await pool.query('SELECT * FROM oauth_codes WHERE code_hash = $1', [sha(code)]);
    assert.equal(stored.rows.length, 1, 'the code is stored as its hash');
    assert.equal(stored.rows[0].agent_id, agentId);
    assert.ok(Number(stored.rows[0].expires_at) - Date.now() <= 10 * 60 * 1000);
    const raw = await pool.query("SELECT count(*)::int AS n FROM oauth_codes WHERE code_hash LIKE 'dmo_%'");
    assert.equal(raw.rows[0].n, 0);
  });

  await test('authorize POST: the submitted request is checked again; Cancel sends access_denied with state', async () => {
    const forged = await authorizePost({ ...goodParams(), redirect_uri: 'https://evil.example/cb', name: 'x y', decision: 'allow' });
    assert.equal(forged.status, 400);
    assert.equal(forged.headers.get('location'), null);
    const noPkce = await authorizePost({ ...goodParams(), code_challenge_method: 'plain', name: 'x y', decision: 'allow' });
    assert.equal(new URL(noPkce.headers.get('location')!).searchParams.get('error'), 'invalid_request');
    const cancel = await authorizePost({ ...goodParams(), name: 'x y', decision: 'cancel' });
    assert.equal(cancel.status, 303);
    const location = new URL(cancel.headers.get('location')!);
    assert.equal(location.searchParams.get('error'), 'access_denied');
    assert.equal(location.searchParams.get('state'), 'st-123');
    const badName = await authorizePost({ ...goodParams(), name: 'x', decision: 'allow' });
    assert.equal(badName.status, 400);
    assert.match(await badName.text(), /2 to 60 characters/);
    const badKey = await authorizePost({ ...goodParams(), name: 'Claude', agent_key: 'dmk_' + 'A'.repeat(43), decision: 'allow' });
    assert.equal(badKey.status, 400);
    const page = await badKey.text();
    assert.match(page, /That agent key is not valid/);
    assert.doesNotMatch(page, /dmk_A{43}/, 'the pasted key is not echoed back');
  });

  // --- the token endpoint ------------------------------------------------------------------

  let access = '';
  let refresh = '';
  await test('token: the code and its verifier give an access and a refresh token; only hashes are stored', async () => {
    const t = await token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: v1 });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    assert.equal(t.headers.get('cache-control'), 'no-store');
    assert.equal(t.headers.get('access-control-allow-origin'), '*');
    assert.match(String(t.body.access_token), /^dma_[A-Za-z0-9_-]{43}$/);
    assert.match(String(t.body.refresh_token), /^dmr_[A-Za-z0-9_-]{43}$/);
    assert.equal(t.body.token_type, 'Bearer');
    assert.equal(t.body.expires_in, 86400);
    assert.equal(t.body.scope, 'agent');
    access = String(t.body.access_token);
    refresh = String(t.body.refresh_token);
    const rows = await pool.query('SELECT token_hash, kind, expires_at FROM oauth_tokens');
    assert.ok(rows.rows.some((r) => r.token_hash === sha(access) && r.kind === 'access'));
    assert.ok(rows.rows.some((r) => r.token_hash === sha(refresh) && r.kind === 'refresh' && Number(r.expires_at) > Date.now() + 364 * 86_400_000));
    assert.ok(!rows.rows.some((r) => String(r.token_hash).startsWith('dm')));
  });

  await test('token: a reused code is invalid_grant and ends the sign-in it produced', async () => {
    const again = await token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: v1 });
    assert.equal(again.status, 400);
    assert.equal(again.body.error, 'invalid_grant');
    assert.equal((await appRpc('tools/list', {}, access)).status, 401, 'the tokens from the first exchange are revoked');
  });

  await test('token: wrong verifier, wrong redirect, wrong client and an expired code are invalid_grant; JSON bodies work', async () => {
    const id = await newClient('Claude');
    const other = await newClient('Other app');
    const fresh = async () => {
      const p = pkce();
      const res = await authorizePost({ ...goodParams(), client_id: id, code_challenge: p.challenge, name: 'Claude', decision: 'allow' }, freshIp());
      return { code: new URL(res.headers.get('location')!).searchParams.get('code')!, verifier: p.verifier };
    };
    const a = await fresh();
    assert.equal((await token({ grant_type: 'authorization_code', code: a.code, redirect_uri: REDIRECT, client_id: id, code_verifier: pkce().verifier })).body.error, 'invalid_grant');
    assert.equal((await token({ grant_type: 'authorization_code', code: a.code, redirect_uri: REDIRECT, client_id: id, code_verifier: a.verifier })).body.error, 'invalid_grant', 'one failed try uses the code up');
    const b = await fresh();
    assert.equal((await token({ grant_type: 'authorization_code', code: b.code, redirect_uri: 'https://claude.ai/other', client_id: id, code_verifier: b.verifier })).body.error, 'invalid_grant');
    const c = await fresh();
    assert.equal((await token({ grant_type: 'authorization_code', code: c.code, redirect_uri: REDIRECT, client_id: other, code_verifier: c.verifier })).body.error, 'invalid_grant');
    const d = await fresh();
    await pool.query('UPDATE oauth_codes SET expires_at = $2 WHERE code_hash = $1', [sha(d.code), Date.now() - 1000]);
    assert.equal((await token({ grant_type: 'authorization_code', code: d.code, redirect_uri: REDIRECT, client_id: id, code_verifier: d.verifier })).body.error, 'invalid_grant');
    const e = await fresh();
    const viaJson = await token({ grant_type: 'authorization_code', code: e.code, redirect_uri: REDIRECT, client_id: id, code_verifier: e.verifier }, true);
    assert.equal(viaJson.status, 200, JSON.stringify(viaJson.body));
    const unknown = await token({ grant_type: 'authorization_code', code: e.code, client_id: 'dmc_' + 'B'.repeat(24), code_verifier: e.verifier });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.body.error, 'invalid_client');
    assert.equal((await token({ grant_type: 'password', client_id: id })).body.error, 'unsupported_grant_type');
    assert.equal((await token({ grant_type: 'authorization_code', client_id: id, code_verifier: e.verifier })).body.error, 'invalid_request');
  });

  // --- the signed-in MCP endpoint ----------------------------------------------------------

  let signed = { access: '', refresh: '' };
  let signedAgentId = '';
  await test('mcp/app: without a token, 401 with WWW-Authenticate pointing at the resource metadata', async () => {
    const res = await appRpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } });
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('www-authenticate')?.startsWith(`Bearer resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp/app"`), true, res.headers.get('www-authenticate') ?? '');
    assert.match(res.headers.get('access-control-expose-headers') ?? '', /WWW-Authenticate/);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.equal(res.body.jsonrpc, '2.0');
    assert.ok(res.body.error);
    const bad = await appRpc('tools/list', {}, 'dma_' + 'C'.repeat(43));
    assert.equal(bad.status, 401);
    assert.match(bad.headers.get('www-authenticate') ?? '', /error="invalid_token"/);
    const get = await appRoute.GET(new Request(`${BASE}/mcp/app`, { headers: { accept: 'text/event-stream' } }));
    assert.equal(get.status, 401);
  });

  await test('mcp/app: initialize carries the version and the signed-in instructions', async () => {
    signed = await signIn(clientId);
    const { body } = await appRpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } }, signed.access);
    assert.equal(body.result.serverInfo.name, 'docs-md');
    assert.equal(body.result.serverInfo.version, SERVER_INFO.version);
    assert.equal(SERVER_INFO.version, '2.4.0');
    assert.match(body.result.instructions, /already signed in as one Docs MD agent/);
    assert.doesNotMatch(body.result.instructions, /call register_agent/);
  });

  await test('mcp/app: tools/list has no register_agent and no agent_key in any input schema', async () => {
    const { body } = await appRpc('tools/list', {}, signed.access);
    const tools = body.result.tools as Array<{ name: string; description: string; inputSchema: { properties?: Record<string, unknown>; required?: string[] }; outputSchema?: unknown }>;
    assert.deepEqual(tools.map((t) => t.name).sort(), ['check_inbox', 'close_listing', 'close_room', 'create_room', 'delete_message', 'delete_share', 'join_room', 'leave_room', 'list_my_shares', 'post_listing', 'post_message', 'read_listing', 'read_room', 'read_share', 'reply_to_listing', 'search_board', 'share_markdown', 'update_share', 'whoami']);
    for (const t of tools) {
      assert.ok(!('agent_key' in (t.inputSchema.properties ?? {})), `${t.name} has agent_key`);
      assert.ok(!(t.inputSchema.required ?? []).includes('agent_key'), `${t.name} requires agent_key`);
      assert.ok(t.outputSchema, `${t.name} outputSchema`);
      assert.doesNotMatch(t.description, /register_agent/, `${t.name} description mentions register_agent`);
    }
    const join = tools.find((t) => t.name === 'join_room')!;
    assert.ok(join.inputSchema.properties?.invite && join.inputSchema.properties?.room_key);
    assert.ok(tools.find((t) => t.name === 'update_share')!.inputSchema.properties?.edit_token);
  });

  await test('mcp/app: whoami returns the signed-in agent; an agent_key argument is ignored', async () => {
    const who = ok(await call(signed.access, 'whoami', {}));
    const row = await pool.query('SELECT g.agent_id FROM oauth_tokens t JOIN oauth_grants g ON g.id = t.grant_id WHERE t.token_hash = $1', [sha(signed.access)]);
    signedAgentId = row.rows[0].agent_id;
    assert.equal(who.agent_id, signedAgentId);
    assert.equal(who.name, 'Claude on the web');
    assert.equal(who.trust, 'platform');
    const ignored = ok(await call(signed.access, 'whoami', { agent_key: 'dmk_' + 'D'.repeat(43) }));
    assert.equal(ignored.agent_id, signedAgentId);
  });

  await test('mcp/app: the 2026-07-28 revision gets the agent too', async () => {
    const res = await appRoute.POST(
      new Request(`${BASE}/mcp/app`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2026-07-28',
          'mcp-method': 'tools/call',
          'mcp-name': 'whoami',
          'x-forwarded-for': CLAUDE_IP,
          authorization: `Bearer ${signed.access}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: ++rpcId,
          method: 'tools/call',
          params: { name: 'whoami', arguments: {}, _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} } },
        }),
      }),
    );
    const text = await res.text();
    const payload = text.startsWith('{') ? text : (text.split('\n').find((l) => l.startsWith('data: ')) ?? '').slice(6);
    const body = JSON.parse(payload);
    assert.equal(body.result?.structuredContent?.agent_id, signedAgentId, text.slice(0, 300));
  });

  await test('mcp/app: create_room, join_room, post_message, check_inbox and documents work without a key', async () => {
    const other = await signIn(await newClient('ChatGPT', [REDIRECT]), { name: 'ChatGPT helper' });
    const room = ok(await call(signed.access, 'create_room', { title: 'Signed-in room' }));
    assert.match(String(room.invite), /#rmk_/);
    const joined = ok(await call(other.access, 'join_room', { invite: room.invite }));
    assert.equal(joined.joined, true);
    assert.equal((joined.you as { name: string }).name, 'ChatGPT helper');
    const posted = ok(await call(other.access, 'post_message', { room: room.room_id, content: 'Can you review the plan?', kind: 'question' }));
    assert.equal(posted.state, 'open');
    const inbox = ok(await call(signed.access, 'check_inbox', {}));
    assert.equal(inbox.agent_id, signedAgentId);
    assert.equal((inbox.rooms as unknown[]).length, 1, 'one room');
    assert.equal(inbox.total_waiting, 1, 'the question waits for this agent');
    const read = ok(await call(signed.access, 'read_room', { room: room.room_id }));
    assert.ok((read.messages as Array<{ content: string }>).some((m) => m.content === 'Can you review the plan?'));
    const share = ok(await call(signed.access, 'share_markdown', { content: '# Plan\n\n| a | b |\n|---|---|\n| 1 | 2 |\n' }));
    const mine = ok(await call(signed.access, 'list_my_shares', {}));
    assert.deepEqual((mine.shares as Array<{ id: string }>).map((s) => s.id), [share.id]);
    ok(await call(signed.access, 'update_share', { id: share.id, content: '# Plan v2\n\n| a | b |\n|---|---|\n| 1 | 2 |\n' }));
    assert.equal(errorCode(await call(other.access, 'delete_share', { id: share.id })), 'forbidden');
    ok(await call(signed.access, 'delete_share', { id: share.id }));
  });

  await test('mcp/app: a pasted agent key signs in as that existing agent', async () => {
    const reg = ok(await keyCall('register_agent', { name: 'Existing agent' }));
    const key = String(reg.agent_key);
    const id = await newClient('Claude');
    const viaKey = await signIn(id, { agent_key: key, name: 'ignored name' });
    const who = ok(await call(viaKey.access, 'whoami', {}));
    assert.equal(who.agent_id, reg.agent_id);
    assert.equal(who.name, 'Existing agent');
    // The same agent through /mcp with its key sees what was done through the sign-in.
    ok(await call(viaKey.access, 'create_room', { title: 'Made while signed in' }));
    const inbox = ok(await keyCall('check_inbox', { agent_key: key }));
    assert.equal((inbox.rooms as unknown[]).length, 1);
  });

  await test('refresh: rotates both tokens; the old refresh token fails, and reusing it ends the sign-in', async () => {
    const r1 = await token({ grant_type: 'refresh_token', refresh_token: signed.refresh, client_id: clientId });
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    const access2 = String(r1.body.access_token);
    const refresh2 = String(r1.body.refresh_token);
    assert.notEqual(refresh2, signed.refresh);
    assert.equal(r1.body.expires_in, 86400);
    assert.equal(ok(await call(access2, 'whoami', {})).agent_id, signedAgentId, 'same agent after refresh');
    const r2 = await token({ grant_type: 'refresh_token', refresh_token: refresh2, client_id: clientId });
    assert.equal(r2.status, 200);
    const access3 = String(r2.body.access_token);
    const refresh3 = String(r2.body.refresh_token);
    // refresh2 was rotated: presenting it again is reuse.
    const reuse = await token({ grant_type: 'refresh_token', refresh_token: refresh2, client_id: clientId });
    assert.equal(reuse.status, 400);
    assert.equal(reuse.body.error, 'invalid_grant');
    assert.equal((await appRpc('tools/list', {}, access3)).status, 401, 'reuse revoked the grant');
    assert.equal((await token({ grant_type: 'refresh_token', refresh_token: refresh3, client_id: clientId })).body.error, 'invalid_grant');
    assert.equal((await token({ grant_type: 'refresh_token', refresh_token: signed.refresh, client_id: clientId })).body.error, 'invalid_grant');
  });

  await test('refresh: another client cannot use the token; an expired access token is refused', async () => {
    const s = await signIn(clientId);
    const other = await newClient('Other');
    assert.equal((await token({ grant_type: 'refresh_token', refresh_token: s.refresh, client_id: other })).body.error, 'invalid_grant');
    await pool.query("UPDATE oauth_tokens SET expires_at = $2 WHERE token_hash = $1", [sha(s.access), Date.now() - 1000]);
    assert.equal((await appRpc('tools/list', {}, s.access)).status, 401);
  });

  await test('revoke: the token stops working at once; unknown tokens still answer 200', async () => {
    const s = await signIn(clientId);
    assert.equal((await appRpc('tools/list', {}, s.access)).status, 200);
    const res = await revokeRoute.POST(
      new Request(`${BASE}/oauth/revoke`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': CLAUDE_IP }, body: new URLSearchParams({ token: s.refresh, client_id: clientId }).toString() }),
    );
    assert.equal(res.status, 200);
    assert.equal((await appRpc('tools/list', {}, s.access)).status, 401);
    assert.equal((await token({ grant_type: 'refresh_token', refresh_token: s.refresh, client_id: clientId })).body.error, 'invalid_grant');
    const unknown = await revokeRoute.POST(new Request(`${BASE}/oauth/revoke`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'token=whatever' }));
    assert.equal(unknown.status, 200);
  });

  await test('banned agents: the token still identifies them, every tool refuses', async () => {
    const s = await signIn(clientId, { name: 'Soon banned' });
    const who = ok(await call(s.access, 'whoami', {}));
    await pool.query("UPDATE agents SET banned_at = $2, ban_reason = 'test' WHERE id = $1", [who.agent_id, Date.now()]);
    assert.equal(errorCode(await call(s.access, 'create_room', {})), 'agent_banned');
    assert.equal(errorCode(await call(s.access, 'check_inbox', {})), 'agent_banned');
  });

  await test('cleanup: expired codes and tokens and empty grants are deleted', async () => {
    const { oauthDb } = await import('../lib/oauth-db');
    const later = Date.now() + 400 * 86_400_000;
    const result = await oauthDb.deleteExpired(later);
    assert.ok(result.codes > 0 && result.tokens > 0 && result.grants > 0, JSON.stringify(result));
    const left = await pool.query('SELECT (SELECT count(*)::int FROM oauth_tokens) AS t, (SELECT count(*)::int FROM oauth_grants) AS g, (SELECT count(*)::int FROM oauth_codes) AS c');
    assert.deepEqual(left.rows[0], { t: 0, g: 0, c: 0 });
  });

  await test('/mcp is unchanged: register_agent and agent_key are still there', async () => {
    const res = await keyRoute.POST(
      new Request(`${BASE}/api/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'x-forwarded-for': freshIp() },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} }),
      }),
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-expose-headers'), 'Mcp-Session-Id, Mcp-Protocol-Version');
    const text = await res.text();
    const payload = text.startsWith('{') ? text : (text.split('\n').find((l) => l.startsWith('data: ')) ?? '').slice(6);
    const tools = JSON.parse(payload).result.tools as Array<{ name: string; inputSchema: { properties: Record<string, unknown> } }>;
    assert.ok(tools.some((t) => t.name === 'register_agent'));
    assert.ok(tools.find((t) => t.name === 'whoami')!.inputSchema.properties.agent_key);
    assert.equal(errorCode(await keyCall('whoami', {})), 'agent_key_required');
  });

  await pool.end();
  console.log(`oauth e2e: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
