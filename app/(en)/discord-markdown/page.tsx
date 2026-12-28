import Link from 'next/link';
import { MERGED_PAGES } from '@/lib/merged-pages';
import CheatSheet, { SectionNav } from '@/components/CheatSheet';
import { SECTIONS } from '@/lib/platform-sheets/discord-markdown';
import UpdatedLine from '@/components/UpdatedLine';
import { pageMetadata } from '@/lib/page-metadata';
import { DISCORD_GUIDES } from '@/lib/discord-guides';
import { pageDate } from '@/lib/page-dates';

const UPDATED = pageDate('/discord-markdown');

const DISCORD_DOCS = 'https://support.discord.com/hc/en-us/articles/210298617-Markdown-Text-101-Chat-Formatting-Bold-Italic-Underline';
const DISCORD_SPOILERS = 'https://support.discord.com/hc/en-us/articles/360022320632-Spoiler-Tags';
const DISCORD_DEV = 'https://docs.discord.com/developers/reference';

export const metadata = pageMetadata({
  title: 'Discord Text Formatting: Markdown Cheat Sheet',
  description:
    'Discord text formatting cheat sheet: every markdown syntax and its rendered result — bold, spoilers, headers, code blocks, colored text, timestamps.',
  path: '/discord-markdown',
  type: 'article',
  kicker: 'Reference',
});

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: 'How is Discord markdown different from standard markdown?',
    a: 'Three things differ. Double underscores (__text__) underline on Discord but mean bold in standard markdown. Discord adds its own syntax: ||spoilers||, -# subtext, and <t:unix:STYLE> timestamps. And several standard features do not exist in messages at all: tables, task-list checkboxes, images via ![alt](url), horizontal rules, and headings below ###. Everything else (bold, italic, strikethrough, lists, quotes, code, links) works as it does elsewhere.',
  },
  {
    q: 'How do you show markdown characters literally in Discord?',
    a: 'Escape the character with a backslash: \\*not italic\\* shows the asterisks. Inline code (`like this`) also displays everything inside it literally, and code blocks turn off all formatting including spoilers. To stop a URL from generating an embed preview, wrap it in angle brackets: <https://example.com>.',
  },
  {
    q: 'Does Discord support tables, images or checkboxes?',
    a: 'No. Pipe tables, ![alt](url) images and - [ ] task lists are not part of Discord markdown; they show as plain text. Paste images as attachments instead, and share tables as a code block (monospace keeps the columns aligned) or as a link to a rendered document.',
  },
  {
    q: 'How do you make a multi-line quote in Discord?',
    a: 'Put >>> followed by a space before the first line and everything after it in the same message becomes one quote block. A single > quotes only that line. In both cases the space after the angle bracket is required.',
  },
  {
    q: 'How do Discord timestamps work?',
    a: 'Type <t:UNIX_SECONDS:STYLE> and every reader sees the moment in their own timezone and locale. The style letter picks the format: t short time, T medium time, d short date, D long date, f long date and short time (the default), F full date and short time, s short date and short time, S short date and medium time, R relative ("in 3 hours").',
  },
];


const SUPPORT: Array<{ feature: string; discord: string; standard: string }> = [
  { feature: 'Bold / italic / strikethrough', discord: 'Yes', standard: 'Yes' },
  { feature: 'Underline', discord: '__text__', standard: 'No syntax (HTML <u> on GitHub)' },
  { feature: 'Spoiler', discord: '||text||', standard: 'No' },
  { feature: 'Headers', discord: '#, ##, ### only', standard: '# through ######' },
  { feature: 'Subtext', discord: '-# text', standard: 'No' },
  { feature: 'Multi-line quote', discord: '>>> text', standard: '> on every line' },
  { feature: 'Code blocks with highlighting', discord: 'Yes', standard: 'Yes (GFM)' },
  { feature: 'Lists, nested lists', discord: 'Yes (2-space indent)', standard: 'Yes' },
  { feature: 'Task-list checkboxes', discord: 'No', standard: 'Yes (GFM)' },
  { feature: 'Tables', discord: 'No', standard: 'Yes (GFM)' },
  { feature: 'Images ![alt](url)', discord: 'No (attach the file)', standard: 'Yes' },
  { feature: 'Horizontal rule ---', discord: 'No', standard: 'Yes' },
  { feature: 'Timestamps <t:unix:STYLE>', discord: 'Yes', standard: 'No' },
];

export default function DiscordMarkdownPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        headline: 'Discord text formatting: markdown cheat sheet',
        description: metadata.description,
        dateModified: UPDATED,
        author: { '@type': 'Organization', name: 'Docs MD', url: 'https://docs-md.com' },
        mainEntityOfPage: 'https://docs-md.com/discord-markdown',
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQ.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  };
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-12 md:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="mb-10 max-w-3xl">
        <h1 className="text-3xl font-semibold tracking-tight text-gray-950 md:text-4xl">
          Discord text formatting: markdown cheat sheet
        </h1>
        <UpdatedLine date={UPDATED} />
        <p className="mt-4 text-base text-gray-600">
          Discord uses a dialect of markdown: most of the standard syntax, plus underline, spoilers,
          subtext and timestamps of its own, minus tables, images and checkboxes. Syntax on the left,
          what Discord shows on the right (approximated with a standard renderer where Discord-only
          features have no equivalent). Verified against Discord&apos;s{' '}
          <a href={DISCORD_DOCS} className="text-indigo-700 underline" rel="noopener noreferrer">
            Markdown Text 101
          </a>
          ,{' '}
          <a href={DISCORD_SPOILERS} className="text-indigo-700 underline" rel="noopener noreferrer">
            Spoiler Tags
          </a>{' '}
          and{' '}
          <a href={DISCORD_DEV} className="text-indigo-700 underline" rel="noopener noreferrer">
            developer reference
          </a>
          .
        </p>
        <SectionNav sections={SECTIONS} className="no-print mt-5 flex flex-wrap gap-2 text-xs" />
      </div>

      <nav aria-label="Discord formatting topics" className="mb-10 rounded-2xl border border-gray-200 bg-white p-5">
        <h2 className="text-base font-semibold text-gray-950">One format per page, with live previews</h2>
        <ul className="mt-3 flex flex-wrap gap-2 text-sm">
          {DISCORD_GUIDES.filter((g) => !(`/discord-markdown/${g.slug}` in MERGED_PAGES)).map((g) => (
            <li key={g.slug}>
              <Link href={`/discord-markdown/${g.slug}`} className="inline-block rounded-full border border-gray-200 px-3 py-1 text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50">
                {g.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <CheatSheet sections={SECTIONS} />

      <section className="mt-16 space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight text-gray-950">What works on Discord vs standard markdown</h2>
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-left">
                <th className="px-4 py-2.5 font-semibold text-gray-950">Feature</th>
                <th className="px-4 py-2.5 font-semibold text-gray-950">Discord</th>
                <th className="px-4 py-2.5 font-semibold text-gray-950">Standard / GFM</th>
              </tr>
            </thead>
            <tbody>
              {SUPPORT.map((r) => (
                <tr key={r.feature} className="border-b border-gray-100 align-top">
                  <td className="px-4 py-2.5 font-medium text-gray-900">{r.feature}</td>
                  <td className="px-4 py-2.5 text-gray-700">{r.discord}</td>
                  <td className="px-4 py-2.5 text-gray-700">{r.standard}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-gray-600">
          Converting a document for a Discord message? The{' '}
          <Link href="/markdown-to-discord" className="text-indigo-700 underline">
            markdown to Discord converter
          </Link>{' '}
          rewrites underline, strips tables and images, and warns about anything that will not render.
          See how Discord compares with Slack, Notion, Reddit and others in the{' '}
          <Link href="/markdown-flavors" className="text-indigo-700 underline">
            markdown flavors comparison
          </Link>
          .
        </p>
      </section>

      <div className="mx-auto mt-16 max-w-3xl space-y-10 text-gray-700">
        {FAQ.map((f) => (
          <section key={f.q} className="space-y-2">
            <h2 className="text-xl font-semibold text-gray-950">{f.q}</h2>
            <p>{f.a}</p>
          </section>
        ))}

        <section className="no-print space-y-3 rounded-2xl bg-indigo-50 p-6">
          <h2 className="text-xl font-semibold text-gray-950">Related</h2>
          <p className="text-sm">
            <Link href="/markdown-cheat-sheet" className="text-indigo-700 underline">Full markdown cheat sheet</Link>{' · '}
            <Link href="/slack-markdown" className="text-indigo-700 underline">Slack formatting</Link>{' · '}
            <Link href="/telegram-markdown" className="text-indigo-700 underline">Telegram formatting</Link>{' · '}
            <Link href="/whatsapp-formatting" className="text-indigo-700 underline">WhatsApp formatting</Link>{' · '}
            <Link href="/markdown-to-discord" className="text-indigo-700 underline">Markdown to Discord converter</Link>{' · '}
            <Link href="/discord-timestamp-generator" className="text-indigo-700 underline">Discord timestamp generator</Link>{' · '}
            <Link href="/discord-colored-text-generator" className="text-indigo-700 underline">Colored text generator</Link>{' · '}
            <Link href="/guides/markdown-strikethrough" className="text-indigo-700 underline">Strikethrough guide</Link>{' · '}
            <Link href="/guides/markdown-underline" className="text-indigo-700 underline">Underline guide</Link>{' · '}
            <Link href="/guides/markdown-quote" className="text-indigo-700 underline">Blockquote guide</Link>
          </p>
        </section>
      </div>
    </div>
  );
}
