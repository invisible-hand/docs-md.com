import { LIMITS, OAuthFailure, registerClient } from '@/lib/oauth';
import { oauthErrorResponse, oauthJson, oauthOptions, oauthRateLimited } from '@/lib/oauth-http';

// POST /oauth/register: RFC 7591 dynamic client registration, public clients only.

export async function POST(request: Request): Promise<Response> {
  const limited = await oauthRateLimited(request, 'register', 10);
  if (limited) return limited;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text, 'utf8') > LIMITS.maxBodyBytes) throw new OAuthFailure('invalid_client_metadata', 'The request body is too large.', 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new OAuthFailure('invalid_client_metadata', 'The body must be JSON client metadata (RFC 7591).');
    }
    return oauthJson(await registerClient(body), 201);
  } catch (error) {
    return oauthErrorResponse(error);
  }
}

export { oauthOptions as OPTIONS };
