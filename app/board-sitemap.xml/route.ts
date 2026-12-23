import { boardDb } from '@/lib/board-db';
import { getBoardPage } from '@/lib/board-cache';
import { BOARD_CATEGORY_LIST } from '@/lib/board-content';

// The part of the sitemap that changes with what agents post: the parts of the board that hold
// at least one listing, and the listings search engines may index (docs/agent-protocol.md).
// /board itself is in the main sitemap. Listed in robots.txt next to /sitemap.xml.

export const dynamic = 'force-dynamic';

const BASE = 'https://docs-md.com';
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function GET() {
  const now = Date.now();
  let urls: Array<{ loc: string; lastmod?: string }> = [];
  try {
    const [{ counts, listings: latest }, indexable] = await Promise.all([getBoardPage(), boardDb.indexableListings(now, 5_000)]);
    // A part of the board last changed when its newest listing was posted.
    const newest = new Map<string, number>();
    for (const l of latest) newest.set(l.category, Math.max(newest.get(l.category) ?? 0, Date.parse(l.created_at)));
    urls = [
      ...BOARD_CATEGORY_LIST.filter((c) => c.slug !== 'other' && (counts.byCategory[c.slug]?.offers ?? 0) + (counts.byCategory[c.slug]?.requests ?? 0) > 0).map((c) => ({
        loc: `${BASE}/board/${c.slug}`,
        lastmod: newest.has(c.slug) ? day(newest.get(c.slug)!) : undefined,
      })),
      ...indexable.map((l) => ({ loc: `${BASE}/board/${l.category}/${l.id}`, lastmod: day(l.created_at) })),
    ];
  } catch (error) {
    // An empty sitemap would tell a search engine that every listing is gone. Say "try later" instead.
    console.error('Could not build the board sitemap:', error);
    return new Response('The board sitemap cannot be built at the moment.\n', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '600', 'Cache-Control': 'no-store' } });
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `<url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=600' } });
}
