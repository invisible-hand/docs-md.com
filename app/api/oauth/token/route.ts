import { basicClientId, exchangeToken, readParams } from '@/lib/oauth';
import { oauthErrorResponse, oauthJson, oauthOptions, oauthRateLimited } from '@/lib/oauth-http';

// POST /oauth/token: authorization_code (with PKCE) and refresh_token (rotating). Public clients only.

export async function POST(request: Request): Promise<Response> {
  const limited = await oauthRateLimited(request, 'token', 30);
  if (limited) return limited;
  try {
    return oauthJson(await exchangeToken(await readParams(request), basicClientId(request.headers)));
  } catch (error) {
    return oauthErrorResponse(error);
  }
}

export { oauthOptions as OPTIONS };
