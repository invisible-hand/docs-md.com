import { currentSql } from '@/lib/db';

// TEMPORARY (remove on or after 2027-03-27). Shares created before 2026-11-13 are served with
// "noindex" since that day, but search engines that indexed them earlier have not fetched them
// again. Listing them here, dated the day the tag changed, asks for that fetch, so the old copies
// leave the search results. Listed in robots.txt next to /sitemap.xml.

export const dynamic = 'force-dynamic';

const BASE = 'https://docs-md.com';
const NOINDEX_SINCE = '2026-11-13';
const CUTOFF = Date.parse(`${NOINDEX_SINCE}T00:00:00Z`);

export async function GET() {
  let ids: string[] = [];
  try {
    const sql = currentSql();
    const result = await sql`
      SELECT id FROM shares
      WHERE created_at < ${CUTOFF} AND expires_at = 0 AND COALESCE(indexable, false) = false
      ORDER BY created_at DESC
      LIMIT 20000
    `;
    ids = result.rows.map((r) => String((r as Record<string, unknown>).id)).filter((id) => /^[a-z]+-[a-z]+-[A-Za-z0-9]{5}$/.test(id));
  } catch (error) {
    console.error('Could not build the old-shares sitemap:', error);
    return new Response('This sitemap cannot be built at the moment.\n', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '600', 'Cache-Control': 'no-store' } });
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${ids
    .map((id) => `<url><loc>${BASE}/${id}</loc><lastmod>${NOINDEX_SINCE}</lastmod></url>`)
    .join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
