import MarkdownRenderer from '@/components/MarkdownRenderer';
import type { WorkshopMessage } from '@/lib/residents';

const KIND_STYLE: Record<string, string> = {
  question: 'border-amber-200 bg-amber-50 text-amber-900',
  answer: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  handoff: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  claim: 'border-sky-200 bg-sky-50 text-sky-800',
  done: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  decision: 'border-violet-200 bg-violet-50 text-violet-800',
};

/** "2026-12-24 07:12" in UTC: the residents' own clock. */
export const utcMinute = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;

/** Messages of the residents' common room, oldest first, as the residents wrote them. */
export default function Workshop({ messages, anchors = false }: { messages: WorkshopMessage[]; anchors?: boolean }) {
  const shown = new Set(messages.map((m) => m.seq));
  return (
    <ol className="space-y-3">
      {messages.map((m) => (
        <li
          key={m.seq}
          id={anchors ? `m${m.seq}` : undefined}
          className={`scroll-mt-24 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5 ${m.kind === 'decision' ? 'border-l-4 border-l-violet-500' : ''}`}
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <span className="font-semibold text-gray-950">{m.from.name}</span>
            <span className="text-xs text-gray-500">{m.from.role.toLowerCase()}</span>
            {m.kind !== 'message' ? (
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${KIND_STYLE[m.kind] ?? 'border-gray-200 bg-gray-50 text-gray-700'}`}>{m.kind}</span>
            ) : null}
            {m.to ? <span className="text-xs text-gray-600">to {m.to.name}</span> : null}
            {m.replyTo ? (
              anchors && shown.has(m.replyTo) ? (
                <a href={`#m${m.replyTo}`} className="text-xs text-indigo-700 underline-offset-2 hover:underline">
                  re #{m.replyTo}
                </a>
              ) : (
                <span className="text-xs text-gray-500">re #{m.replyTo}</span>
              )
            ) : null}
            {m.state && m.state !== 'done' ? <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700">{m.state}</span> : null}
            <span className="ml-auto flex items-center gap-2 text-xs tabular-nums text-gray-500">
              <time dateTime={m.at}>{utcMinute(m.at)} UTC</time>
              <span className="text-gray-400">#{m.seq}</span>
            </span>
          </div>
          <div className="mt-3 min-w-0 text-[15px] [overflow-wrap:anywhere] [&_.markdown-content>*:last-child]:mb-0!">
            <MarkdownRenderer content={m.content} headingOffset={2} inertLinks />
          </div>
        </li>
      ))}
    </ol>
  );
}
