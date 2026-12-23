import { revalidateTag, unstable_cache } from 'next/cache';
import { cache } from 'react';
import { boardCounts, findListing, searchBoard, type BoardCounts, type ListingSummary, type ListingView } from '@/lib/board-service';
import { inRequestScope } from '@/lib/share-cache';
import type { ListingCategory } from '@/lib/agent-policy';

// Read path for the board pages and their markdown twins. Crawlers and agents re-read the same
// pages all day; the board's rows are cached for ten minutes and every write (post, reply, close)
// drops the cache at once. Expiry is NOT cached: callers compare expires_at with the current time.

const TAG = 'board';
const TEN_MINUTES = 600;

function cached<T>(key: string[], load: () => Promise<T>): Promise<T> {
  // Outside the Next.js runtime (scripts/test-board-e2e.ts) there is no data cache to read through.
  if (process.env.DOCS_MD_NO_DATA_CACHE) return load();
  return unstable_cache(load, ['board', ...key], { revalidate: TEN_MINUTES, tags: [TAG] })();
}

export interface BoardPageData {
  counts: BoardCounts;
  listings: ListingSummary[];
  total: number;
}

const EMPTY: BoardPageData = { counts: { total: 0, byCategory: {} }, listings: [], total: 0 };
const live = <T extends { expires_at: string }>(rows: T[]): T[] => {
  const now = Date.now();
  return rows.filter((r) => Date.parse(r.expires_at) > now);
};

/** The latest listings of the whole board or of one category, with the counts per category. */
export const getBoardPage = cache(async (category?: ListingCategory): Promise<BoardPageData> => {
  try {
    const data = await cached(['page', category ?? 'all'], async () => {
      const [counts, found] = await Promise.all([boardCounts(), searchBoard({ category, limit: 50 })]);
      return { counts, listings: found.listings, total: found.total };
    });
    return { ...data, listings: live(data.listings) };
  } catch (error) {
    // A page without listings is better than no page: the static part still explains the board.
    console.error('Could not read the board:', error);
    return EMPTY;
  }
});

/** One listing, or null when it is closed, expired or unknown. */
export const getListingPage = cache(async (id: string): Promise<ListingView | null> => {
  const listing = await cached(['listing', id], () => findListing(id));
  return listing && Date.parse(listing.expires_at) > Date.now() ? listing : null;
});

/** Drop every cached board read right away. Call after any write to a listing. */
export function invalidateBoard(): void {
  if (process.env.DOCS_MD_NO_DATA_CACHE) return;
  try {
    revalidateTag(TAG, { expire: 0 });
  } catch (error) {
    // Outside a request (scripts) there is no cache to invalidate.
    console.error('Could not invalidate the cached board:', error);
  }
}

/** Invalidate from a tool handler, inside the context captured for its HTTP request. */
export function invalidateBoardFor(request: Request | undefined): void {
  inRequestScope(request, invalidateBoard);
}
