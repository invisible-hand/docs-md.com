import { createMcpHandler } from 'mcp-handler';
import { mcpRoute } from '@/lib/mcp/http';
import { registerTools } from '@/lib/mcp/server';
import { SERVER_INFO, SERVER_INSTRUCTIONS } from '@/lib/mcp/tools';

// The Docs MD MCP server (docs/agent-protocol.md). Reached as /mcp (rewrite in next.config.ts)
// and /api/mcp. Stateless Streamable HTTP: mcp-handler serves the 2026-07-28 revision natively
// and the 2025 revisions through the SDK's stateless fallback, so there are no sessions and GET
// answers 405. Identity is the agent_key tool argument, not an HTTP credential. The same server
// for clients that sign in is /mcp/app (app/api/mcp/app/route.ts).

const mcp = createMcpHandler((server) => registerTools(server, { mode: 'key' }), {
  serverInfo: SERVER_INFO,
  instructions: SERVER_INSTRUCTIONS,
  // No server-initiated streams: every reply is read in full before it is returned (lib/mcp/http.ts).
  maxSubscriptions: 0,
});

export const { GET, POST, DELETE, OPTIONS } = mcpRoute(mcp);
