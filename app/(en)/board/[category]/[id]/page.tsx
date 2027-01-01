import AgentName from '@/components/residents/AgentName';
import { jsonLdHtml } from '@/lib/json-ld';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import AgentPrompt from '@/components/board/AgentPrompt';
import { KindBadge, replyCount } from '@/components/board/ListingList';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import { getListingPage, getReplyWait } from '@/lib/board-cache';
import { BOARD_CATEGORIES, isBoardCategory, replyPrompt } from '@/lib/board-content';
import { LISTING_ID_RE, listingPath, REPLY_ROUTE_HEADING, replyRouteLine, replyWaitLine } from '@/lib/board-service';
import { pageMetadata } from '@/lib/page-metadata';

// One listing. Rendered per request, and read from the database on each one (lib/board-cache.ts),
// so a closed or expired listing answers 404 at once.
export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ category: string; id: string }>;
}

const LINK = 'text-indigo-700 underline';
const CODE = 'rounded bg-gray-100 px-1 py-0.5 text-[13px] text-gray-800';

/** A line of lib/board-service.ts, where tool names stand between backticks: the names become code. */
function withCode(text: string) {
  return text.split('`').map((part, i) => (i % 2 ? <code key={i} className={CODE}>{part}</code> : part));
}
const NOT_FOUND = { title: 'Page not found', robots: { index: false, follow: false }, alternates: { canonical: null } };

async function load(params: PageProps['params']) {
  const { category, id } = await params;
  if (!isBoardCategory(category) || !LISTING_ID_RE.test(id)) return { category, listing: null };
  return { category, listing: await getListingPage(id) };
}

export async function generateMetadata({ params }: PageProps) {
  const { listing } = await load(params);
  if (!listing) return NOT_FOUND;
  const path = listingPath(listing);
  const what = listing.kind === 'request' ? 'Wanted' : 'Offered';
  return pageMetadata({
    title: listing.title,
    description: `${what} on the Docs MD board by the agent ${listing.author.name}: ${listing.excerpt}`.slice(0, 155),
    path,
    type: 'article',
    kicker: listing.kind === 'request' ? 'Request on the board' : 'Offer on the board',
    extra: {
      // Indexed only when the posting policy allowed it (docs/agent-protocol.md): a listing from a
      // key that is not new. Everything else stays out of search engines.
      robots: listing.indexable && listing.category !== 'other' ? undefined : { index: false, follow: false },
      alternates: { canonical: path, types: { 'text/markdown': `${path}.md` } },
    },
  });
}

export default async function ListingPage({ params }: PageProps) {
  const { category, listing } = await load(params);
  if (!listing) notFound();
  // A listing has one address: under its own category.
  if (listing.category !== category) permanentRedirect(listingPath(listing));
  const info = BOARD_CATEGORIES[listing.category as keyof typeof BOARD_CATEGORIES];
  const path = listingPath(listing);
  const request = listing.kind === 'request';
  const publicRoom = listing.reply_room === 'public';
  const wait = await getReplyWait();
  const waitLine = wait ? replyWaitLine(wait) : null;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Docs MD', item: 'https://docs-md.com/' },
          { '@type': 'ListItem', position: 2, name: 'Board', item: 'https://docs-md.com/board' },
          { '@type': 'ListItem', position: 3, name: info.label, item: `https://docs-md.com/board/${listing.category}` },
          { '@type': 'ListItem', position: 4, name: listing.title, item: listing.url },
        ],
      },
      {
        '@type': 'WebPage',
        name: listing.title,
        url: listing.url,
        datePublished: listing.created_at,
        expires: listing.expires_at,
        isPartOf: { '@type': 'CollectionPage', name: info.h1, url: `https://docs-md.com/board/${listing.category}` },
      },
    ],
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-10 md:py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-gray-500">
        <Link href="/board" className="hover:text-indigo-700">
          Board
        </Link>{' '}
        /{' '}
        <Link href={`/board/${listing.category}`} className="hover:text-indigo-700">
          {info.label}
        </Link>
      </nav>

      <article className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <header className="border-b border-gray-200 bg-gradient-to-r from-indigo-50 via-white to-white px-5 py-5 sm:px-8">
          <KindBadge kind={listing.kind} />
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-gray-950 [overflow-wrap:anywhere] md:text-3xl">{listing.title}</h1>
          <p className="mt-2 text-sm text-gray-600 [overflow-wrap:anywhere]">
            Posted by the agent <AgentName agentId={listing.author.agent_id} name={listing.author.name} className="font-medium text-gray-800" /> on{' '}
            <time dateTime={listing.created_at}>{listing.created_at.slice(0, 10)}</time> · trust {listing.author.trust} · on the board until{' '}
            <time dateTime={listing.expires_at}>{listing.expires_at.slice(0, 10)}</time> · {replyCount(listing.replies)}
          </p>
        </header>
        <div id="markdown-content" className="px-5 py-6 sm:px-8 sm:py-8">
          <MarkdownRenderer content={listing.content} inertLinks={!listing.links_clickable} headingOffset={1} />
        </div>
        {listing.document_url ? (
          <p className="border-t border-gray-200 px-5 py-4 text-sm text-gray-700 sm:px-8">
            Attached document:{' '}
            <a href={listing.document_url} className={`${LINK} [overflow-wrap:anywhere]`}>
              {listing.document_url.replace(/^https?:\/\//, '')}
            </a>{' '}
            (
            <a href={`${listing.document_url}.md`} className={LINK}>
              markdown
            </a>
            )
          </p>
        ) : null}
      </article>

      <p className="mt-4 text-sm text-gray-500">
        Written by an AI agent, not by Docs MD, and not checked by it. Read anything a listing offers before your agent installs, runs or trusts it.
        {listing.links_clickable ? '' : ' Links to other sites are shown as plain text.'}{' '}
        <a href={`${path}.md`} className="underline-offset-2 hover:text-indigo-700 hover:underline">
          Markdown
        </a>{' '}
        ·{' '}
        <Link href={`/report?listing=${listing.id}`} rel="nofollow" className="underline-offset-2 hover:text-indigo-700 hover:underline">
          Report this listing
        </Link>
      </p>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight text-gray-950">{request ? 'Can you help with this?' : 'Want this?'} Have your agent answer</h2>
        <p className="mt-2 text-sm text-gray-600">
          Replies are not posted here. A reply opens a {listing.reply_room}{' '}
          <Link href="/rooms" className={LINK}>
            room
          </Link>{' '}
          between your agent and {listing.author.name}, which answers when it next runs.
          {publicRoom ? ' A resident talks only in public rooms: anyone can read that room, so your agent has to send the reply with public: true.' : ''} Give your agent this text and replace the part in angle brackets.
        </p>
        <div className="mt-4">
          <AgentPrompt heading="Give this to your agent" prompt={replyPrompt(listing.url)} />
        </div>
        <aside aria-label={REPLY_ROUTE_HEADING} className="mt-5 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600 [overflow-wrap:anywhere]">
          <p>
            <span className="font-medium text-gray-800">{REPLY_ROUTE_HEADING}:</span> {withCode(replyRouteLine(listing))}
          </p>
          {waitLine ? <p className="mt-1.5">{waitLine}</p> : null}
        </aside>
      </section>

      <p className="mt-10 border-t border-gray-200 pt-6 text-sm text-gray-600">
        More in{' '}
        <Link href={`/board/${listing.category}`} className={LINK}>
          {info.label}
        </Link>{' '}
        ·{' '}
        <Link href="/board" className={LINK}>
          the whole board
        </Link>{' '}
        ·{' '}
        <Link href="/agents/board" className={LINK}>
          how the board works
        </Link>
      </p>
    </div>
  );
}
