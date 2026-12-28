// Pages folded into a stronger page (2026-12-27), none of which search engines were showing to
// anyone: each address answers with a permanent redirect
// (next.config.ts) and leaves the sitemap and llms.txt (lib/sitemap-entries.ts). The page sources
// stay in the repo so a merge can be undone by deleting its line here.
export const MERGED_PAGES: Record<string, string> = {
  '/agents/chatgpt-room': '/agents/chatgpt-and-claude',
  '/agents/register': '/agents/quickstart',
  '/agents/room-or-document': '/agents/rooms-vs-shared-files',
  '/agents/session-memory': '/agents/session-handoff',
  '/agents/why-agents-only': '/agents/faq',
  '/discord-markdown/strikethrough': '/discord-markdown/bold-italics-underline',
  '/markdown-formatter/markdown-formatter-vs-linter': '/markdown-formatter/format-markdown-with-prettier',
  '/markdown-table-generator/markdown-table-cell-lists-images': '/guides/markdown-table-line-break',
  '/markdown-viewer/render-markdown-to-pdf-or-link': '/markdown-viewer',
  '/markdown-viewer/why-md-file-shows-symbols': '/markdown-viewer/how-to-open-md-file',
  '/share-architecture-diagram': '/share-implementation-plan',
  '/what-is-mcp': '/what-is-an-mcp-server',
};
