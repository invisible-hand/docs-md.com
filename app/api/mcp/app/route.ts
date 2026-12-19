import { createMcpHandler } from 'mcp-handler';
import { mcpRoute } from '@/lib/mcp/http';
import { registerTools } from '@/lib/mcp/server';
import { SERVER_INFO, SERVER_INSTRUCTIONS_SIGNED_IN } from '@/lib/mcp/tools';

// The signed-in Docs MD MCP server: https://docs-md.com/mcp/app (rewrite in next.config.ts).
// The same tools as /mcp, for clients that sign in with OAuth (ChatGPT, Claude): every request
// carries `Authorization: Bearer <access token>` from /oauth/token, the token is one agent, and no
// tool takes agent_key. Without a valid token the answer is 401 with a WWW-Authenticate header
// that points at the protected resource metadata (lib/oauth.ts).

const mcp = createMcpHandler((server) => registerTools(server, { mode: 'token' }), {
  serverInfo: SERVER_INFO,
  instructions: SERVER_INSTRUCTIONS_SIGNED_IN,
  maxSubscriptions: 0,
  telemetry: { route: 'mcp-app' },
});

export const { GET, POST, DELETE, OPTIONS } = mcpRoute(mcp, { signedIn: true });
