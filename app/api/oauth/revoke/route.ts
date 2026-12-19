import { basicClientId, readParams, revokeToken } from '@/lib/oauth';
import { OAUTH_CORS, oauthErrorResponse, oauthOptions, oauthRateLimited } from '@/lib/oauth-http';

// POST /oauth/revoke (RFC 7009): ends the sign-in behind an access or refresh token. Always 200,
// also for a token that is unknown or already revoked.

export async function POST(request: Request): Promise<Response> {
  const limited = await oauthRateLimited(request, 'revoke', 30);
  if (limited) return limited;
  try {
    const params = await readParams(request);
    await revokeToken(params.token, params.client_id || basicClientId(request.headers));
    return new Response(null, { status: 200, headers: { ...OAUTH_CORS, 'Cache-Control': 'no-store' } });
  } catch (error) {
    return oauthErrorResponse(error);
  }
}

export { oauthOptions as OPTIONS };
