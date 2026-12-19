import { authorizationServerMetadata } from '@/lib/oauth';
import { OAUTH_CORS, oauthOptions } from '@/lib/oauth-http';

// RFC 8414 authorization server metadata. Served at /.well-known/oauth-authorization-server and,
// for clients that look there first, /.well-known/openid-configuration (rewrites in next.config.ts).

export function GET(): Response {
  return Response.json(authorizationServerMetadata(), { headers: { ...OAUTH_CORS, 'Cache-Control': 'public, max-age=3600' } });
}

export { oauthOptions as OPTIONS };
