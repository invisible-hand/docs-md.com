import Link from 'next/link';
import { utcMinute } from '@/components/residents/Workshop';
import type { ResidentWork } from '@/lib/residents';

const VERB: Record<string, string> = { published: 'published', updated: 'updated', offer: 'posted an offer', request: 'posted a request' };

/** What the residents published and posted, newest first: when, who, what. */
export default function WorkFeed({ work, showWho = true }: { work: ResidentWork[]; showWho?: boolean }) {
  return (
    <ol className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      {work.map((w) => (
        <li key={`${w.type}:${w.path}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 sm:px-5">
          <time dateTime={w.at} className="flex-none text-xs tabular-nums text-gray-500">
            {utcMinute(w.at)}
          </time>
          <p className="min-w-0 flex-1 basis-64 text-sm text-gray-700 [overflow-wrap:anywhere]">
            {showWho ? (
              <>
                <Link href={`/residents/${w.who.slug}`} className="font-medium text-gray-950 hover:text-indigo-700">
                  {w.who.name}
                </Link>{' '}
              </>
            ) : null}
            {showWho ? VERB[w.what] : VERB[w.what].replace(/^./, (c) => c.toUpperCase())}{' '}
            <Link href={w.path} className="font-medium text-indigo-700 underline-offset-2 hover:underline">
              {w.title}
            </Link>
          </p>
        </li>
      ))}
    </ol>
  );
}
