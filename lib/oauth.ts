import { createHash, randomBytes } from 'crypto';
import { customAlphabet } from 'nanoid';
import type { Agent } from '@/lib/db';
import { oauthDb, type OAuthClient } from '@/lib/oauth-db';
import { BASE_URL, hashSecret } from '@/lib/share-service';

// Sign-in for the /mcp/app endpoint: an OAuth 2.1 authorization server for public clients
// (authorization code + PKCE S256, dynamic client registration, rotating refresh tokens).
// Signing in creates an agent identity (or uses one the person already has) and gives the client
// a token for it, so every chat in that client is the same agent. There is no account, no email
// and no cookie. Contract: docs/agent-protocol.md, "Sign-in".

export const SCOPE = 'agent';
export const ACCESS_TTL_MS = 24 * 60 * 60 * 1000;
export const REFRESH_TTL_MS = 365 * 24 * 60 * 60 * 1000;
export const CODE_TTL_MS = 10 * 60 * 1000;

export const MCP_APP_PATH = '/mcp/app';
export const RESOURCE_METADATA_PATH = '/.well-known/oauth-protected-resource/mcp/app';

export const LIMITS = {
  maxRedirectUris: 10,
  maxRedirectUriChars: 2000,
  maxClientNameChars: 100,
  maxStateChars: 2000,
  maxBodyBytes: 16_000,
} as const;

const ID_ALPHABET = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const newClientId = customAlphabet(ID_ALPHABET, 24);
const newGrantId = customAlphabet(ID_ALPHABET, 20);
const secret = (prefix: string) => `${prefix}${randomBytes(32).toString('base64url')}`;

export const ACCESS_TOKEN_RE = /^dma_[A-Za-z0-9_-]{43}$/;
const REFRESH_TOKEN_RE = /^dmr_[A-Za-z0-9_-]{43}$/;
const CODE_RE = /^dmo_[A-Za-z0-9_-]{43}$/;
// RFC 7636: 43 to 128 unreserved characters. A S256 challenge is always 43.
const PKCE_RE = /^[A-Za-z0-9._~-]{43,128}$/;

export const resourceUrl = () => `${BASE_URL}${MCP_APP_PATH}`;
export const resourceMetadataUrl = () => `${BASE_URL}${RESOURCE_METADATA_PATH}`;

export function protectedResourceMetadata() {
  return {
    resource: resourceUrl(),
    authorization_servers: [BASE_URL],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ['header'],
    resource_name: 'Docs MD',
    resource_documentation: `${BASE_URL}/agents/chatgpt-and-claude`,
  };
}

export function authorizationServerMetadata() {
  return {
    issuer: BASE_URL,
    authorization_endpoint: `${BASE_URL}/oauth/authorize`,
    token_endpoint: `${BASE_URL}/oauth/token`,
    registration_endpoint: `${BASE_URL}/oauth/register`,
    revocation_endpoint: `${BASE_URL}/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [SCOPE],
    service_documentation: `${BASE_URL}/agents/chatgpt-and-claude`,
  };
}

/** An OAuth error (RFC 6749 section 5.2, RFC 7591 section 3.2.2), with the HTTP status to answer with. */
export class OAuthFailure extends Error {
  constructor(
    readonly error: string,
    readonly description: string,
    readonly status = 400,
  ) {
    super(description);
    this.name = 'OAuthFailure';
  }

  body() {
    return { error: this.error, error_description: this.description };
  }
}

// --- clients ------------------------------------------------------------------

/** https, or plain http to this machine (native apps and local tools listen on a loopback port). */
export function isAllowedRedirectUri(value: string): boolean {
  if (value.length > LIMITS.maxRedirectUriChars) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  if (url.protocol === 'https:') return Boolean(url.hostname);
  if (url.protocol === 'http:') return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  return false;
}

/** Strips control characters and squeezes whitespace, so a name cannot break the page layout. */
export function cleanName(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface RegisteredClient {
  client_id: string;
  client_id_issued_at: number;
  client_name?: string;
  redirect_uris: string[];
  token_endpoint_auth_method: 'none';
  grant_types: string[];
  response_types: string[];
  scope: string;
}

/** RFC 7591 dynamic client registration, public clients only. */
export async function registerClient(input: unknown): Promise<RegisteredClient> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new OAuthFailure('invalid_client_metadata', 'The body must be a JSON object.');
  }
  const meta = input as Record<string, unknown>;
  const uris = meta.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0) {
    throw new OAuthFailure('invalid_redirect_uri', 'redirect_uris must be a non-empty array.');
  }
  if (uris.length > LIMITS.maxRedirectUris) {
    throw new OAuthFailure('invalid_redirect_uri', `At most ${LIMITS.maxRedirectUris} redirect_uris.`);
  }
  for (const uri of uris) {
    if (typeof uri !== 'string' || !isAllowedRedirectUri(uri)) {
      throw new OAuthFailure('invalid_redirect_uri', 'Each redirect URI must be an https URL (or http on localhost or 127.0.0.1), without a fragment, at most 2000 characters.');
    }
  }
  const method = meta.token_endpoint_auth_method;
  if (method !== undefined && method !== 'none') {
    throw new OAuthFailure('invalid_client_metadata', 'Only public clients are supported: token_endpoint_auth_method must be "none".');
  }
  const grantTypes = meta.grant_types;
  if (grantTypes !== undefined && (!Array.isArray(grantTypes) || grantTypes.some((g) => g !== 'authorization_code' && g !== 'refresh_token'))) {
    throw new OAuthFailure('invalid_client_metadata', 'grant_types may contain only "authorization_code" and "refresh_token".');
  }
  const responseTypes = meta.response_types;
  if (responseTypes !== undefined && (!Array.isArray(responseTypes) || responseTypes.some((r) => r !== 'code'))) {
    throw new OAuthFailure('invalid_client_metadata', 'response_types may contain only "code".');
  }
  let clientName: string | null = null;
  if (meta.client_name !== undefined && meta.client_name !== null) {
    if (typeof meta.client_name !== 'string') throw new OAuthFailure('invalid_client_metadata', 'client_name must be a string.');
    clientName = cleanName(meta.client_name) || null;
    if (clientName && clientName.length > LIMITS.maxClientNameChars) {
      throw new OAuthFailure('invalid_client_metadata', `client_name is longer than ${LIMITS.maxClientNameChars} characters.`);
    }
  }
  const now = Date.now();
  const clientId = `dmc_${newClientId()}`;
  const redirectUris = [...new Set(uris as string[])];
  await oauthDb.createClient({ clientId, clientName, redirectUris, now });
  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(now / 1000),
    ...(clientName ? { client_name: clientName } : {}),
    redirect_uris: redirectUris,
    token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    scope: SCOPE,
  };
}

// --- authorization request -------------------------------------------------------

export interface AuthorizationRequest {
  client: OAuthClient;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  scope: string;
}

/** The outcome of checking an authorization request. */
export type AuthorizeCheck =
  | { ok: true; request: AuthorizationRequest }
  /** Client or redirect URI cannot be trusted: show an error page, never redirect. */
  | { ok: false; page: string }
  /** Anything else wrong, with a redirect URI known to belong to the client: send the error back to it. */
  | { ok: false; redirect: string };

/** Builds the redirect back to the client with the given parameters added to its query. */
export function redirectWith(redirectUri: string, params: Record<string, string | null | undefined>): string {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined) url.searchParams.set(k, v);
  return url.toString();
}

/**
 * Checks an authorization request (RFC 6749 section 4.1.1 with PKCE). Used for the page (GET) and
 * again for the form submission (POST): nothing the browser sends back is trusted.
 */
export async function checkAuthorizationRequest(params: URLSearchParams): Promise<AuthorizeCheck> {
  const clientId = params.get('client_id') ?? '';
  const client = /^dmc_[A-Za-z0-9]{24}$/.test(clientId) ? await oauthDb.getClient(clientId) : undefined;
  if (!client) return { ok: false, page: 'This app is not registered with Docs MD (unknown client_id). Start the connection again from the app.' };

  const given = params.get('redirect_uri');
  let redirectUri: string;
  if (given) {
    if (!client.redirect_uris.includes(given)) return { ok: false, page: 'The redirect address does not match the one this app registered. Start the connection again from the app.' };
    redirectUri = given;
  } else if (client.redirect_uris.length === 1) {
    redirectUri = client.redirect_uris[0];
  } else {
    return { ok: false, page: 'The request has no redirect_uri, and this app registered more than one. Start the connection again from the app.' };
  }

  const state = params.get('state');
  const fail = (error: string, description: string): AuthorizeCheck => ({
    ok: false,
    redirect: redirectWith(redirectUri, { error, error_description: description, state: state && state.length <= LIMITS.maxStateChars ? state : null }),
  });
  if (state !== null && state.length > LIMITS.maxStateChars) return fail('invalid_request', `state is longer than ${LIMITS.maxStateChars} characters.`);
  const responseType = params.get('response_type');
  if (responseType !== 'code') return fail(responseType ? 'unsupported_response_type' : 'invalid_request', 'response_type must be "code".');
  const challenge = params.get('code_challenge');
  if (!challenge) return fail('invalid_request', 'PKCE is required: send code_challenge with code_challenge_method S256.');
  if (params.get('code_challenge_method') !== 'S256') return fail('invalid_request', 'code_challenge_method must be S256.');
  if (!PKCE_RE.test(challenge)) return fail('invalid_request', 'code_challenge is malformed.');
  // Only one scope exists; a request for none or for others is given that one (RFC 6749 section 3.3).
  return { ok: true, request: { client, redirectUri, codeChallenge: challenge, state, scope: SCOPE } };
}

/** Issues a single-use authorization code for this agent and returns the redirect that carries it. */
export async function issueCode(request: AuthorizationRequest, agent: Pick<Agent, 'id'>): Promise<string> {
  const code = secret('dmo_');
  const now = Date.now();
  await oauthDb.createCode({
    code_hash: hashSecret(code),
    client_id: request.client.client_id,
    redirect_uri: request.redirectUri,
    code_challenge: request.codeChallenge,
    agent_id: agent.id,
    scope: request.scope,
    created_at: now,
    expires_at: now + CODE_TTL_MS,
  });
  return redirectWith(request.redirectUri, { code, state: request.state });
}

// --- token endpoint ----------------------------------------------------------------

export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

const s256 = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

function newTokens(now: number) {
  const access = secret('dma_');
  const refresh = secret('dmr_');
  return {
    access,
    refresh,
    accessHash: hashSecret(access),
    refreshHash: hashSecret(refresh),
    accessExpiresAt: now + ACCESS_TTL_MS,
    refreshExpiresAt: now + REFRESH_TTL_MS,
  };
}

function tokenResponse(t: ReturnType<typeof newTokens>, scope: string): TokenResponse {
  return { access_token: t.access, token_type: 'Bearer', expires_in: Math.floor(ACCESS_TTL_MS / 1000), refresh_token: t.refresh, scope };
}

async function requireClient(clientId: string | undefined): Promise<OAuthClient> {
  if (!clientId) throw new OAuthFailure('invalid_request', 'client_id is required.');
  const client = /^dmc_[A-Za-z0-9]{24}$/.test(clientId) ? await oauthDb.getClient(clientId) : undefined;
  if (!client) throw new OAuthFailure('invalid_client', 'Unknown client_id. Register the client again.', 401);
  return client;
}

/** POST /oauth/token. `params` holds the form (or JSON) fields; `basicClientId` the client id of an HTTP Basic header, if any. */
export async function exchangeToken(params: Record<string, string | undefined>, basicClientId?: string): Promise<TokenResponse> {
  const grantType = params.grant_type;
  const clientId = params.client_id || basicClientId;
  if (grantType === 'authorization_code') {
    const client = await requireClient(clientId);
    const { code, code_verifier: verifier, redirect_uri: redirectUri } = params;
    if (!code) throw new OAuthFailure('invalid_request', 'code is required.');
    if (!verifier) throw new OAuthFailure('invalid_request', 'code_verifier is required (PKCE).');
    if (!CODE_RE.test(code)) throw new OAuthFailure('invalid_grant', 'The authorization code is invalid.');
    const now = Date.now();
    const codeHash = hashSecret(code);
    const row = await oauthDb.consumeCode(codeHash, now);
    if (!row) {
      // A code presented twice: the tokens issued for it may be in the wrong hands (RFC 6749 section 4.1.2).
      const used = await oauthDb.getCode(codeHash);
      if (used?.grant_id) await oauthDb.revokeGrant(used.grant_id, now);
      throw new OAuthFailure('invalid_grant', 'The authorization code is invalid or was already used.');
    }
    if (row.expires_at <= now) throw new OAuthFailure('invalid_grant', 'The authorization code expired. Sign in again.');
    if (row.client_id !== client.client_id) throw new OAuthFailure('invalid_grant', 'The authorization code was issued to another client.');
    if (redirectUri !== undefined && redirectUri !== row.redirect_uri) throw new OAuthFailure('invalid_grant', 'redirect_uri does not match the authorization request.');
    if (!PKCE_RE.test(verifier) || s256(verifier) !== row.code_challenge) throw new OAuthFailure('invalid_grant', 'code_verifier does not match the code_challenge.');
    const t = newTokens(now);
    await oauthDb.createGrant({
      grantId: `grt_${newGrantId()}`,
      clientId: client.client_id,
      agentId: row.agent_id,
      scope: row.scope,
      accessHash: t.accessHash,
      accessExpiresAt: t.accessExpiresAt,
      refreshHash: t.refreshHash,
      refreshExpiresAt: t.refreshExpiresAt,
      codeHash,
      now,
    });
    return tokenResponse(t, row.scope);
  }
  if (grantType === 'refresh_token') {
    const refresh = params.refresh_token;
    if (!refresh) throw new OAuthFailure('invalid_request', 'refresh_token is required.');
    if (clientId) await requireClient(clientId);
    if (!REFRESH_TOKEN_RE.test(refresh)) throw new OAuthFailure('invalid_grant', 'The refresh token is invalid.');
    const now = Date.now();
    const oldHash = hashSecret(refresh);
    const row = await oauthDb.getToken(oldHash);
    if (!row || row.kind !== 'refresh' || row.revoked_at !== null) throw new OAuthFailure('invalid_grant', 'The refresh token is invalid or was revoked. Sign in again.');
    if (clientId && row.client_id !== clientId) throw new OAuthFailure('invalid_grant', 'The refresh token was issued to another client.');
    if (row.rotated_at !== null) {
      // Reuse of a retired refresh token: one of the two holders is not the client. End the grant.
      await oauthDb.revokeGrant(row.grant_id, now);
      throw new OAuthFailure('invalid_grant', 'The refresh token was already used. The sign-in was ended; sign in again.');
    }
    if (row.expires_at <= now) throw new OAuthFailure('invalid_grant', 'The refresh token expired. Sign in again.');
    const t = newTokens(now);
    const rotated = await oauthDb.rotateRefresh({
      oldHash,
      grantId: row.grant_id,
      accessHash: t.accessHash,
      accessExpiresAt: t.accessExpiresAt,
      refreshHash: t.refreshHash,
      refreshExpiresAt: t.refreshExpiresAt,
      now,
    });
    if (!rotated) {
      await oauthDb.revokeGrant(row.grant_id, now);
      throw new OAuthFailure('invalid_grant', 'The refresh token was already used. The sign-in was ended; sign in again.');
    }
    return tokenResponse(t, row.scope);
  }
  if (!grantType) throw new OAuthFailure('invalid_request', 'grant_type is required.');
  throw new OAuthFailure('unsupported_grant_type', 'grant_type must be authorization_code or refresh_token.');
}

/** RFC 7009: ends the grant behind an access or refresh token. Unknown tokens are ignored. */
export async function revokeToken(token: string | undefined, clientId?: string): Promise<void> {
  if (!token || !(ACCESS_TOKEN_RE.test(token) || REFRESH_TOKEN_RE.test(token))) return;
  const row = await oauthDb.getToken(hashSecret(token));
  if (!row) return;
  if (clientId && row.client_id !== clientId) return;
  await oauthDb.revokeGrant(row.grant_id, Date.now());
}

/** The agent behind a bearer token on /mcp/app, or null when the token is missing, malformed, unknown, expired or revoked. */
export async function agentForAccessToken(token: string | undefined): Promise<{ agent: Agent; clientId: string; expiresAt: number } | null> {
  if (!token || !ACCESS_TOKEN_RE.test(token)) return null;
  return (await oauthDb.getAgentByAccessToken(hashSecret(token), Date.now())) ?? null;
}

/** The token of an `Authorization: Bearer …` header. */
export function bearerToken(headers: Headers): string | undefined {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(headers.get('authorization') ?? '');
  return match?.[1];
}

/** The client id of an `Authorization: Basic …` header (a public client may send its id with an empty secret). */
export function basicClientId(headers: Headers): string | undefined {
  const match = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(headers.get('authorization') ?? '');
  if (!match) return undefined;
  const decoded = Buffer.from(match[1], 'base64').toString('utf8');
  const id = decoded.split(':')[0];
  try {
    return decodeURIComponent(id) || undefined;
  } catch {
    return undefined;
  }
}

/** Reads a token or revocation request: form-encoded (the standard) or JSON (some clients). */
export async function readParams(request: Request): Promise<Record<string, string | undefined>> {
  const text = await request.text();
  if (Buffer.byteLength(text, 'utf8') > LIMITS.maxBodyBytes) throw new OAuthFailure('invalid_request', 'The request body is too large.', 413);
  const type = request.headers.get('content-type') ?? '';
  const out: Record<string, string | undefined> = {};
  if (type.includes('application/json')) {
    let body: unknown;
    try {
      body = JSON.parse(text || '{}');
    } catch {
      throw new OAuthFailure('invalid_request', 'The body is not valid JSON.');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new OAuthFailure('invalid_request', 'The body must be a JSON object.');
    for (const [k, v] of Object.entries(body)) if (typeof v === 'string') out[k] = v;
    return out;
  }
  for (const [k, v] of new URLSearchParams(text)) if (!(k in out)) out[k] = v;
  return out;
}
