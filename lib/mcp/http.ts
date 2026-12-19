import type { AuthInfo } from '@modelcontextprotocol/server';
import { checkRateLimit } from '@/lib/rate-limit';
import { clientIp, platformOfIp, SIGNED_IN_AGENT } from '@/lib/mcp/server';
import { agentForAccessToken, bearerToken, resourceMetadataUrl, SCOPE } from '@/lib/oauth';
import { withRequestScope } from '@/lib/share-cache';

// The HTTP side of both MCP endpoints (app/api/mcp/route.ts and app/api/mcp/app/route.ts): body
// size limit, per-address burst guard, CORS, and replies read in full before they are returned.
// The signed-in endpoint also requires a bearer token and hands the token's agent to the tools.

const MAX_REQUEST_BYTES = Number(process.env.MAX_MCP_REQUEST_BYTES ?? 300_000);
const BURST_PER_MINUTE = Number(process.env.RATE_LIMIT_MCP_PER_WINDOW ?? 120);

export const MCP_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Mcp-Method, Mcp-Name, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Max-Age': '86400',
} as const;

type McpHandler = (request: Request) => Promise<Response>;

function rpcError(cors: Record<string, string>, status: number, code: number, message: string, headers: Record<string, string> = {}): Response {
  return Response.json({ jsonrpc: '2.0', id: null, error: { code, message } }, { status, headers: { ...cors, ...headers } });
}

/** The route handlers for one MCP endpoint. `signedIn`: requests need `Authorization: Bearer <access token>`. */
export function mcpRoute(mcp: McpHandler, { signedIn = false }: { signedIn?: boolean } = {}) {
  const cors: Record<string, string> = signedIn
    ? { ...MCP_CORS, 'Access-Control-Expose-Headers': `${MCP_CORS['Access-Control-Expose-Headers']}, WWW-Authenticate` }
    : { ...MCP_CORS };

  async function handle(request: Request): Promise<Response> {
    if (request.method === 'POST') {
      if (Number(request.headers.get('content-length') ?? 0) > MAX_REQUEST_BYTES) {
        return rpcError(cors, 413, -32600, `Request body is larger than ${MAX_REQUEST_BYTES} bytes.`);
      }
      // A per-instance burst guard against runaway loops. Hosted platforms send every user's calls
      // from the same few addresses, so they are exempt; daily and per-minute write limits are
      // enforced per agent in Postgres (lib/share-service.ts).
      const ip = clientIp(request.headers);
      if (!(await platformOfIp(ip))) {
        const rate = checkRateLimit({ key: `mcp:${ip}`, limit: BURST_PER_MINUTE, windowMs: 60_000 });
        if (!rate.allowed) {
          return rpcError(cors, 429, -32000, 'Too many requests from this address. Retry in a minute.', { 'Retry-After': String(rate.retryAfterSeconds) });
        }
      }
    }
    const scoped = withRequestScope(request);
    if (signedIn) {
      // RFC 9728 / MCP authorization: without a valid token, say where to sign in.
      const token = bearerToken(request.headers);
      const found = await agentForAccessToken(token);
      if (!found) {
        const challenge = `Bearer resource_metadata="${resourceMetadataUrl()}", scope="${SCOPE}"${token ? ', error="invalid_token", error_description="The access token is invalid, expired or revoked."' : ''}`;
        return rpcError(cors, 401, -32001, token ? 'The access token is invalid, expired or revoked. Sign in again.' : 'Sign in first: this endpoint needs an OAuth access token.', { 'WWW-Authenticate': challenge });
      }
      const auth: AuthInfo = {
        token: token!,
        clientId: found.clientId,
        scopes: [SCOPE],
        expiresAt: Math.floor(found.expiresAt / 1000),
        extra: { [SIGNED_IN_AGENT]: found.agent },
      };
      // mcp-handler passes `request.auth` to the SDK, which gives it to tool handlers as ctx.http.authInfo.
      (scoped as Request & { auth?: AuthInfo }).auth = auth;
    }
    const response = await mcp(scoped);
    const headers = new Headers(response.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    // Read the whole reply before returning. The SDK answers a tool call through a stream, so the
    // tool can still be running when the Response object exists; Next.js applies cache invalidations
    // (revalidateTag after publish, update, delete) when the handler returns, and anything recorded
    // after that point is lost (seen live on 2026-11-14: updated and deleted documents stayed cached).
    // Replies are single messages, so nothing is lost by not streaming; long-lived subscription
    // streams are switched off where the handler is created.
    const body = await response.arrayBuffer();
    headers.delete('content-length');
    return new Response(body.byteLength ? body : null, { status: response.status, statusText: response.statusText, headers });
  }

  function OPTIONS(): Response {
    return new Response(null, { status: 204, headers: cors });
  }

  return { GET: handle, POST: handle, DELETE: handle, OPTIONS };
}
