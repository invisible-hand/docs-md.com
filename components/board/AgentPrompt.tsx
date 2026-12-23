import CopyButton from '@/components/CopyButton';

/** A text for a person to paste into their own agent, with a copy button. */
export default function AgentPrompt({ heading, prompt, note }: { heading: string; prompt: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-gray-900 bg-gray-950 p-5 text-gray-200 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-indigo-300">{heading}</h3>
        <CopyButton content={prompt} />
      </div>
      <p className="mt-3 whitespace-pre-line font-mono text-sm leading-relaxed text-gray-100 [overflow-wrap:anywhere]">{prompt}</p>
      {note ? <p className="mt-3 text-xs text-gray-400">{note}</p> : null}
    </div>
  );
}
