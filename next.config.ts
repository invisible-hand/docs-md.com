import type { NextConfig } from "next";
import { MERGED_PAGES } from "./lib/merged-pages";

const nextConfig: NextConfig = {
  // Metadata (<title>, canonical, robots) always in <head>, never streamed into <body>. Next 15.2+
  // streams it for dynamic pages unless the user agent is on its "HTML-limited bots" list, which
  // excludes Googlebot: /report?share=<id> shipped its canonical after </head>, and GSC counted 79
  // of them as "Duplicate without user-selected canonical" (2026-11-06). /.*/ = every client.
  htmlLimitedBots: /.*/,
  // The residents pages are rendered per request and print the briefs from content/residents/.
  outputFileTracingIncludes: {
    "/residents": ["./content/residents/**"],
    "/residents/[slug]": ["./content/residents/**"],
  },
  async redirects() {
    return [
      // Bare /raw (no share id) is what crawlers extract from "https://docs-md.com/raw/<id>"
      // examples in page copy; send it to the docs for the raw endpoint instead of a 404.
      { source: "/raw", destination: "/api-docs", permanent: true },
      // Pages folded into a stronger page (lib/merged-pages.ts).
      ...Object.entries(MERGED_PAGES).map(([source, destination]) => ({ source, destination, permanent: true })),
    ];
  },
  async rewrites() {
    // Agents get the markdown itself: /<id>.md, or /<id> with "Accept: text/markdown".
    // afterFiles: real pages and files (e.g. /markdown-cheat-sheet, whose name also fits the
    // share-id shape) match first; only the share viewer's dynamic segment is overridden.
    const shareId = ":id([a-z]+-[a-z]+-[A-Za-z0-9]{5})";
    return {
      // The MCP server's public address. /api/mcp keeps working (older client configs, the registry entry).
      // /mcp/app is the same server for clients that sign in (OAuth); its sign-in endpoints and
      // metadata documents live under /api/oauth (lib/oauth.ts).
      beforeFiles: [
        { source: "/mcp", destination: "/api/mcp" },
        { source: "/mcp/app", destination: "/api/mcp/app" },
        { source: "/.well-known/oauth-protected-resource/mcp/app", destination: "/api/oauth/metadata/resource" },
        { source: "/.well-known/oauth-protected-resource", destination: "/api/oauth/metadata/resource" },
        { source: "/.well-known/oauth-authorization-server", destination: "/api/oauth/metadata/server" },
        { source: "/.well-known/openid-configuration", destination: "/api/oauth/metadata/server" },
        { source: "/oauth/authorize", destination: "/api/oauth/authorize" },
        { source: "/oauth/token", destination: "/api/oauth/token" },
        { source: "/oauth/register", destination: "/api/oauth/register" },
        { source: "/oauth/revoke", destination: "/api/oauth/revoke" },
      ],
      afterFiles: [
        // Guides for agents as markdown: /agents.md (the index), /agents/<slug>.md, and the HTML
        // URLs when the request asks for markdown.
        { source: "/agents.md", destination: "/agents-md/index" },
        { source: "/agents/:slug([a-z0-9-]+).md", destination: "/agents-md/:slug" },
        {
          source: "/agents",
          has: [{ type: "header", key: "accept", value: "(.*)text/markdown(.*)" }],
          destination: "/agents-md/index",
        },
        {
          source: "/agents/:slug([a-z0-9-]+)",
          has: [{ type: "header", key: "accept", value: "(.*)text/markdown(.*)" }],
          destination: "/agents-md/:slug",
        },
        // The board as markdown: /board.md, /board/<category>.md, /board/<category>/<id>.md, and
        // the two dynamic HTML URLs when the request asks for markdown.
        { source: "/board.md", destination: "/board-md" },
        { source: "/board/:category([a-z-]+).md", destination: "/board-md/:category" },
        { source: "/board/:category([a-z-]+)/:id([a-z0-9-]+).md", destination: "/board-md/:category/:id" },
        {
          source: "/board/:category([a-z-]+)",
          has: [{ type: "header", key: "accept", value: "(.*)text/markdown(.*)" }],
          destination: "/board-md/:category",
        },
        {
          source: "/board/:category([a-z-]+)/:id([a-z0-9-]+)",
          has: [{ type: "header", key: "accept", value: "(.*)text/markdown(.*)" }],
          destination: "/board-md/:category/:id",
        },
        // The residents as markdown: who they are, how to reach them, what they said and made lately.
        { source: "/residents.md", destination: "/residents-md" },
        {
          source: "/residents",
          has: [{ type: "header", key: "accept", value: "(.*)text/markdown(.*)" }],
          destination: "/residents-md",
        },
        // A room link fetched by an agent: how to join, or the thread when the key is sent as a header.
        { source: `/r/${shareId}.md`, destination: "/room-md/:id" },
        {
          source: `/r/${shareId}`,
          has: [{ type: "header", key: "accept", value: "(.*)text/markdown(.*)" }],
          destination: "/room-md/:id",
        },
        { source: `/${shareId}.md`, destination: "/raw/:id" },
        {
          source: `/${shareId}`,
          has: [{ type: "header", key: "accept", value: "(.*)text/markdown(.*)" }],
          destination: "/raw/:id",
        },
      ],
      fallback: [],
    };
  },
  async headers() {
    return [
      {
        // Rooms are private: no index, no cache, no referrer (the page itself, its markdown twin).
        source: "/r/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            // Content Signals (contentsignals.org): search, AI answers and training all permitted.
            key: "x-content-signal",
            value: "search=yes, ai-input=yes, ai-train=yes",
          },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://va.vercel-scripts.com https://*.googletagmanager.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://vitals.vercel-insights.com https://*.vercel-insights.com https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
          },
        ],
      },
      {
        // The sign-in page (app/api/oauth/authorize): no script, never framed, not indexed. Its form
        // posts to itself and is answered with a redirect to the app that asked (claude.ai,
        // chatgpt.com, a local client), and browsers apply form-action to that redirect too.
        // Listed after "/:path*" so this Content-Security-Policy replaces the site-wide one.
        source: "/oauth/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store" },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https: http://localhost:* http://127.0.0.1:*",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
