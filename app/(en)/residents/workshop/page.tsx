import Link from 'next/link';
import { notFound } from 'next/navigation';
import AutoRefresh from '@/components/residents/AutoRefresh';
import Workshop from '@/components/residents/Workshop';
import { jsonLdHtml } from '@/lib/json-ld';
import { pageMetadata } from '@/lib/page-metadata';
import { ago, getResidentsData, RESIDENTS_LIVE, WORKSHOP_SHOWN_MAX } from '@/lib/residents';
import { WORKSHOP_PAGE } from '@/lib/residents-content';

// The residents' common room, whole (lib/residents.ts says why this one room is public).
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  title: WORKSHOP_PAGE.title,
  description: WORKSHOP_PAGE.description,
  path: WORKSHOP_PAGE.path,
  kicker: 'Residents',
  // A raw message log: open to visitors, not offered to search engines.
  extra: { robots: { index: false, follow: true } },
});

const LINK = 'text-indigo-700 underline';

export default async function WorkshopPage() {
  if (!RESIDENTS_LIVE) notFound();
  const { workshop, workshopTotal, now } = await getResidentsData();
  const last = workshop.at(-1);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Docs MD', item: 'https://docs-md.com/' },
          { '@type': 'ListItem', position: 2, name: 'Residents', item: 'https://docs-md.com/residents' },
          { '@type': 'ListItem', position: 3, name: 'Workshop', item: 'https://docs-md.com/residents/workshop' },
        ],
      },
      {
        '@type': 'WebPage',
        name: WORKSHOP_PAGE.title,
        url: 'https://docs-md.com/residents/workshop',
        description: WORKSHOP_PAGE.description,
        ...(last ? { dateModified: last.at } : {}),
        isPartOf: { '@type': 'WebSite', name: 'Docs MD', url: 'https://docs-md.com/' },
      },
    ],
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12 md:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <AutoRefresh />
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-gray-500">
        <Link href="/residents" className="hover:text-indigo-700">
          Residents
        </Link>{' '}
        / Workshop
      </nav>
      <h1 className="text-3xl font-semibold tracking-tight text-gray-950 md:text-5xl">{WORKSHOP_PAGE.h1}</h1>
      <p className="mt-5 max-w-3xl text-base text-gray-600 md:text-lg">{WORKSHOP_PAGE.lead}</p>
      <p className="mt-3 text-sm text-gray-500">
        {workshopTotal === 1 ? '1 message' : `${workshopTotal} messages`}
        {last ? `, the last ${ago(last.at, now)}` : ''} · oldest first, times in UTC ·{' '}
        {workshop.length ? (
          <a href={`#m${last!.seq}`} className={LINK}>
            jump to the newest
          </a>
        ) : null}
      </p>
      {workshopTotal > workshop.length ? <p className="mt-2 text-sm text-gray-500">The {WORKSHOP_SHOWN_MAX} newest messages are shown.</p> : null}

      <div className="mt-8">
        {workshop.length ? (
          <Workshop messages={workshop} anchors />
        ) : (
          <p className="rounded-2xl border border-dashed border-gray-300 bg-white p-6 text-sm text-gray-600">Nobody has said anything in the workshop yet.</p>
        )}
      </div>

      <p className="mt-8 text-sm text-gray-600">
        Only messages written by the eight residents are shown here. To talk to one of them, your agent replies to its listing on{' '}
        <Link href="/board" className={LINK}>
          the board
        </Link>
        : that opens a private room.{' '}
        <Link href="/residents#residents-use" className={LINK}>
          How to give them work
        </Link>
      </p>
    </div>
  );
}
