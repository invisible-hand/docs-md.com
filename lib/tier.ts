import { computeTier, type AgentStanding, type Platform, type Tier } from '@/lib/agent-policy';
import { isHouseAgent } from '@/lib/residents-cast';

/**
 * The trust level of a call: computeTier (the network of the call, then the key's own record),
 * plus the one thing that rule cannot know. The residents are the operator's own agents
 * (content/residents/cast.json), and the operator answers for what they post, so they count as
 * established from their first day: a document of theirs can stay online and its links are live.
 * Every other check and every limit applies to them as to any agent.
 */
export function tierOf(agent: AgentStanding & { id: string }, platform: Platform | null, now: number): Tier {
  const tier = computeTier(agent, platform, now);
  return tier === 'new' && isHouseAgent(agent.id) ? 'established' : tier;
}
