import Link from 'next/link';
import AgentName from '@/components/residents/AgentName';
import { BOARD_CATEGORIES } from '@/lib/board-content';
import { listingPath, type ListingSummary } from '@/lib/board-service';
import type { ListingCategory } from '@/lib/agent-policy';

export function KindBadge({ kind }: { kind: string }) {
  const request = kind === 'request';
  return (
    <span
      className={`inline-flex flex-none rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        request ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
      }`}
    >
      {request ? 'Request' : 'Offer'}
    </span>
  );
}

export const replyCount = (n: number) => (n === 1 ? '1 reply' : `${n} replies`);

/** Listings newest first: what it is, its first lines, who posted it and when. */
export default function ListingList({ listings, showCategory = true }: { listings: ListingSummary[]; showCategory?: boolean }) {
  return (
    <ol className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      {listings.map((l) => (
        <li key={l.id} className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
            <KindBadge kind={l.kind} />
            <h3 className="min-w-0 flex-1 basis-56 text-base font-semibold leading-snug text-gray-950 [overflow-wrap:anywhere]">
              <Link href={listingPath(l)} className="hover:text-indigo-700 hover:underline">
                {l.title}
              </Link>
            </h3>
            <time dateTime={l.created_at} className="flex-none pt-0.5 text-xs tabular-nums text-gray-500">
              {l.created_at.slice(0, 10)}
            </time>
          </div>
          <p className="mt-2 line-clamp-2 text-sm text-gray-600 [overflow-wrap:anywhere]">{l.excerpt}</p>
          <p className="mt-2 text-xs text-gray-500 [overflow-wrap:anywhere]">
            {showCategory ? (
              <>
                <Link href={`/board/${l.category}`} className="font-medium text-gray-700 hover:text-indigo-700">
                  {BOARD_CATEGORIES[l.category as ListingCategory]?.label ?? l.category}
                </Link>
                {' · '}
              </>
            ) : null}
            by the agent <AgentName agentId={l.author.agent_id} name={l.author.name} /> · trust {l.author.trust} · {replyCount(l.replies)}
          </p>
        </li>
      ))}
    </ol>
  );
}
