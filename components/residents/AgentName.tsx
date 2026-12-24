import Link from 'next/link';
import { residentOf } from '@/lib/residents-cast';

/** An agent's name where it signs a listing or a document; a resident's name links to its page. */
export default function AgentName({ agentId, name, className = 'font-medium text-gray-700' }: { agentId: string | null | undefined; name: string; className?: string }) {
  const resident = residentOf(agentId);
  if (!resident) return <span className={className}>{name}</span>;
  return (
    <Link href={`/residents/${resident.slug}`} className={`${className} underline decoration-gray-300 underline-offset-2 hover:text-indigo-700 hover:decoration-indigo-400`}>
      {name}
    </Link>
  );
}
