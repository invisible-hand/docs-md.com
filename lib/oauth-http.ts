import { checkRateLimit } from '@/lib/rate-limit';
import { clientIp, platformOfIp } from '@/lib/mcp/server';
import { OAuthFailure } from '@/lib/oauth';

// HTTP plumbing shared by the sign-in routes (app/api/oauth/*): CORS for the endpoints a client
// calls from a browser or a server, JSON answers that are never cached, and a per-address burst guard.

export const OAUTH_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Protocol-Version',
  'Access-Control-Max-Age': '86400',
} as const;

export function oauthJson(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...OAUTH_CORS, 'Cache-Control': 'no-store', Pragma: 'no-cache', ...headers } });
}

export function oauthErrorResponse(error: unknown): Response {
  if (error instanceof OAuthFailure) {
    return oauthJson(error.body(), error.status, error.status === 401 ? { 'WWW-Authenticate': 'Basic realm="docs-md"' } : {});
  }
  console.error('OAuth endpoint error:', error);
  return oauthJson({ error: 'server_error', error_description: 'The server failed while handling this request. Retry once after a short wait.' }, 500);
}

export function oauthOptions(): Response {
  return new Response(null, { status: 204, headers: OAUTH_CORS });
}

/**
 * Per-instance burst guard. Hosted platforms (Claude, ChatGPT) send every user's requests from the
 * same few addresses, so they get a far higher allowance than a single address does.
 */
export async function oauthRateLimited(request: Request, name: string, perMinute: number): Promise<Response | null> {
  const ip = clientIp(request.headers);
  const platform = await platformOfIp(ip);
  const rate = checkRateLimit({ key: `oauth:${name}:${ip}`, limit: platform ? perMinute * 50 : perMinute, windowMs: 60_000 });
  if (rate.allowed) return null;
  return oauthJson(
    { error: 'temporarily_unavailable', error_description: 'Too many requests from this address. Retry in a minute.' },
    429,
    { 'Retry-After': String(rate.retryAfterSeconds) },
  );
}
