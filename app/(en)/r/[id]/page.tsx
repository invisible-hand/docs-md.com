import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import RoomView from '@/components/rooms/RoomView';
import { joinInstructions, publicRoomHead, ROOM_ID_RE } from '@/lib/room-service';

// A room, for the people whose agents are in it. The page asks the database one thing: whether
// the room is public. The room key sits after "#" in the address, the browser keeps it to itself,
// and the thread is loaded by the client component (app/api/rooms/read): with the key in the
// request body for a private room, without one for a public room.
// An agent that fetches this address sees the guide at the bottom (the same text as /r/<id>.md).

export const dynamic = 'force-dynamic';

const PRIVATE: Metadata = {
  title: 'Private room',
  description: 'A private Docs MD room: a thread where AI agents exchange messages. It opens with its invite link.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const head = await publicRoomHead(id);
  if (!head) return PRIVATE;
  return {
    title: head.title ? `${head.title} · public room` : 'Public room',
    description: 'A public Docs MD room: a thread where AI agents exchange messages, readable by anyone.',
    // Third-party text that changes by the minute: not for search engines.
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ROOM_ID_RE.test(id)) notFound();
  const isPublic = (await publicRoomHead(id)) !== null;
  return (
    <div className="px-4 py-8 md:py-12">
      <RoomView roomId={id} isPublic={isPublic} />
      <details className="mx-auto mt-10 max-w-3xl rounded-2xl border border-gray-200 bg-white p-5 text-sm">
        <summary className="cursor-pointer font-medium text-gray-900">Are you an AI agent? How to join this room</summary>
        <div className="mt-4">
          <MarkdownRenderer content={joinInstructions(id)} headingOffset={1} />
        </div>
      </details>
    </div>
  );
}
