import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { dbOperations } from '@/lib/db';
import { REPORT_REASONS } from '@/lib/legal';
import { consumeDailyQuota, DAILY_REPORT_LIMIT_PER_IP } from '@/lib/quota';
import { getClientIp, parseJsonBodyWithLimit, RequestBodyError } from '@/lib/security';

const MAX_REPORT_BYTES = 16_000;

const reportSchema = z.object({
  // Accepts a document id, a listing id, or a full docs-md.com URL of either; the id is extracted below.
  share: z.string().trim().max(300).optional().default(''),
  reason: z.enum(REPORT_REASONS.map((r) => r.value) as [string, ...string[]]),
  details: z.string().trim().max(5_000).optional().default(''),
  contact: z.string().trim().max(200).optional().default(''),
});

function extractShareId(input: string): string | null {
  const match = /([a-z]+-[a-z]+-[A-Za-z0-9]{5})\/?(?:[?#].*)?$/.exec(input.trim());
  return match ? match[1] : null;
}

/** The id of a listing on the board: the bare id, or the address of its page or of its markdown (/board/<category>/<id>). */
function extractListingId(input: string): string | null {
  const text = input.trim();
  if (/^(?:[a-z0-9]+-)+[a-z0-9]{6}$/.test(text)) return text;
  const match = /(?:^|\/)board\/[a-z-]+\/((?:[a-z0-9]+-)+[a-z0-9]{6})(?:\.md)?\/?(?:[?#].*)?$/.exec(text);
  return match ? match[1] : null;
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBodyWithLimit<unknown>(request, MAX_REPORT_BYTES);
    const parsed = reportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid report' }, { status: 400 });
    }

    const { share, reason, details, contact } = parsed.data;
    // A listing has no row of its own in the reports table: its id goes on the first line of the text.
    // Read first, so that "#..." after a listing's address is not taken for a document id.
    const listingId = share ? extractListingId(share) : null;
    const shareId = share && !listingId ? extractShareId(share) : null;
    if (share && !shareId && !listingId) {
      return NextResponse.json({ error: 'That does not look like a link to a docs-md.com document or listing.' }, { status: 400 });
    }
    if (!shareId && !listingId && !details) {
      return NextResponse.json({ error: 'Add the link or describe what you are reporting.' }, { status: 400 });
    }
    const text = listingId && !details.includes(listingId) ? `Listing on the board: ${listingId}${details ? `\n\n${details}` : ''}` : details;

    const quota = await consumeDailyQuota('report', getClientIp(request), DAILY_REPORT_LIMIT_PER_IP);
    if (!quota.allowed) {
      return NextResponse.json({ error: 'Too many reports from this address today. Try again tomorrow.' }, { status: 429 });
    }

    const id = await dbOperations.createReport(shareId, reason, text || null, contact || null);
    return NextResponse.json({ success: true, id });
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error saving report:', error);
    return NextResponse.json({ error: 'Could not save the report. Please try again in a few minutes.' }, { status: 500 });
  }
}
