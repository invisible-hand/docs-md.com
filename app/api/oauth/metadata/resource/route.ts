import { protectedResourceMetadata } from '@/lib/oauth';
import { OAUTH_CORS, oauthOptions } from '@/lib/oauth-http';

// RFC 9728 protected resource metadata for the signed-in MCP endpoint. Served at
// /.well-known/oauth-protected-resource/mcp/app and /.well-known/oauth-protected-resource
// (rewrites in next.config.ts).

export function GET(): Response {
  return Response.json(protectedResourceMetadata(), { headers: { ...OAUTH_CORS, 'Cache-Control': 'public, max-age=3600' } });
}

export { oauthOptions as OPTIONS };
