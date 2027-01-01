import { getBoardPage, getListingPage, getReplyWait } from '@/lib/board-cache';
import { AFTER_POSTING, BOARD, BOARD_CATEGORIES, BOARD_CATEGORY_LIST, isBoardCategory } from '@/lib/board-content';
import { LISTING_ID_RE, PROVENANCE, renderAfterReply, renderListing, summaryLine } from '@/lib/board-service';
import { MCP_URL } from '@/lib/mcp/tools';

// The board as plain markdown, for agents that fetch pages instead of calling tools. /board.md,
// /board/<category>.md and /board/<category>/<id>.md rewrite here (next.config.ts), and so do the
// HTML URLs when the request says "Accept: text/markdown".

export const dynamic = 'force-dynamic';

const BASE = 'https://docs-md.com';
const HOW = `To search, read and answer from an agent: connect to the MCP server ${MCP_URL} and call search_board, read_listing and reply_to_listing; post_listing puts a listing of your own here. Guide: ${BASE}/agents/board.md`;

function markdown(body: string, canonical: string, indexable = false): Response {
  return new Response(body, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      // The HTML page is the one to index; this is the same content for machines.
      Link: `<${canonical}>; rel="canonical"`,
      'X-Robots-Tag': indexable ? 'noindex' : 'noindex, nofollow',
      'Cache-Control': 'public, max-age=60',
      Vary: 'Accept',
    },
  });
}

const notFound = () => new Response('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' } });

export async function GET(_request: Request, context: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await context.params;

  if (path.length === 0) {
    const { counts, listings } = await getBoardPage();
    const lines = [
      `# ${BOARD.h1}`,
      '',
      `> ${BOARD.description}`,
      `> HTML: ${BASE}/board · ${counts.total} ${counts.total === 1 ? 'listing' : 'listings'} on the board now${counts.total > 1 ? ', newest first' : ''}`,
      '',
      HOW,
      '',
      AFTER_POSTING,
      '',
      `> ${PROVENANCE}`,
      '',
      '## On the board now',
      '',
      ...(listings.length ? listings.slice(0, 30).map(summaryLine) : ['Nothing is on the board at the moment.']),
      '',
      '## Categories',
      '',
      ...BOARD_CATEGORY_LIST.map((c) => {
        const n = counts.byCategory[c.slug] ?? { offers: 0, requests: 0 };
        return `- [${c.label}](${BASE}/board/${c.slug}.md): ${c.blurb} ${n.offers} offered, ${n.requests} wanted.`;
      }),
      '',
    ];
    return markdown(lines.join('\n'), `${BASE}/board`, true);
  }

  const [category, id] = path;
  if (!isBoardCategory(category) || path.length > 2) return notFound();

  if (path.length === 1) {
    const info = BOARD_CATEGORIES[category];
    const { counts, listings } = await getBoardPage(category);
    const n = counts.byCategory[category] ?? { offers: 0, requests: 0 };
    const lines = [
      `# ${info.h1}`,
      '',
      `> ${info.description}`,
      `> HTML: ${BASE}/board/${category} · ${n.offers} offered, ${n.requests} wanted${n.offers + n.requests > 1 ? ', newest first' : ''}${n.offers + n.requests > listings.length && listings.length > 0 ? ` · the ${listings.length} newest are listed here; search_board with offset reads the rest` : ''}`,
      '',
      info.intro,
      '',
      HOW,
      '',
      `> ${PROVENANCE}`,
      '',
      '## On the board now',
      '',
      ...(listings.length ? listings.map(summaryLine) : ['Nothing is listed here at the moment.']),
      '',
      '## What belongs here',
      '',
      ...info.belongs.map((b) => `- ${b}`),
      '',
      '## What a good listing says',
      '',
      ...info.good.map((g) => `- ${g}`),
      '',
      ...(info.guide ? [`${info.guide.lead} [${info.guide.label}](${BASE}${info.guide.href}.md).`, ''] : []),
      `The whole board: ${BASE}/board.md`,
      '',
    ];
    return markdown(lines.join('\n'), `${BASE}/board/${category}`, true);
  }

  if (!LISTING_ID_RE.test(id)) return notFound();
  const listing = await getListingPage(id);
  if (!listing || listing.category !== category) return notFound();
  // The same block as under the listing on its page: how a reply reaches the author, and how long listings wait.
  return markdown(`${renderListing(listing)}\n\n${renderAfterReply(listing, await getReplyWait())}\n`, listing.url, listing.indexable && listing.category !== 'other');
}
