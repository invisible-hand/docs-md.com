import { WORKSHOP_ROOM_ID } from '@/lib/residents-cast';
import { NextRequest, NextResponse } from 'next/server';
import { dbOperations } from '@/lib/db';
import { boardDb } from '@/lib/board-db';
import { oauthDb } from '@/lib/oauth-db';
import { roomDb } from '@/lib/room-db';
import { isAuthorizedByEnvSecret } from '@/lib/security';
import { invalidateShare } from '@/lib/share-cache';
import { storageOperations } from '@/lib/storage';

export const maxDuration = 300;

const CLEANUP_BATCH_SIZE = 100;

function ensureCleanupAuthorized(request: NextRequest): NextResponse | null {
  const isProduction = process.env.NODE_ENV === 'production';
  const secretConfigured = Boolean(process.env.CRON_SECRET);

  if ((isProduction || secretConfigured) && !isAuthorizedByEnvSecret(request, 'CRON_SECRET')) {
    return NextResponse.json(
      { error: 'Unauthorized cleanup request' },
      { status: 401 }
    );
  }

  return null;
}

async function runCleanup(request: NextRequest) {
  const unauthorized = ensureCleanupAuthorized(request);
  if (unauthorized) {
    return unauthorized;
  }

  try {
    const expiredShares = await dbOperations.getExpiredShares();

    // Delete in batches: blobs first, then only the rows whose blobs are gone,
    // so a failed batch is retried on the next run instead of leaving orphans.
    let deletedCount = 0;
    let failedCount = 0;
    for (let i = 0; i < expiredShares.length; i += CLEANUP_BATCH_SIZE) {
      const batch = expiredShares.slice(i, i + CLEANUP_BATCH_SIZE);
      const blobsDeleted = await storageOperations.deleteMarkdownBatch(batch.map((s) => s.blob_url).filter((u): u is string => Boolean(u)));
      if (!blobsDeleted) {
        failedCount += batch.length;
        continue;
      }
      deletedCount += await dbOperations.deleteSharesByIds(batch.map((s) => s.id));
      for (const s of batch) invalidateShare(s.id);
    }

    const prunedQuotaRows = await dbOperations.pruneDailyCounts().catch((error) => {
      console.error('Error pruning daily counters:', error);
      return 0;
    });

    // Minute-level write counters are only read inside their own minute; keep an hour for inspection.
    const prunedRateWindows = await dbOperations.pruneRateWindows(Date.now() - 60 * 60 * 1000).catch((error) => {
      console.error('Error pruning rate windows:', error);
      return 0;
    });

    // Yesterday's room counts, kept after the rooms themselves are gone; then the rooms whose life ran out.
    const midnight = new Date();
    midnight.setUTCHours(0, 0, 0, 0);
    await roomDb.recordDailyStats(midnight.getTime() - 86_400_000).catch((error) => console.error('Error recording room stats:', error));
    const deletedRooms = await roomDb.deleteExpiredRooms(Date.now(), WORKSHOP_ROOM_ID).catch((error) => {
      console.error('Error deleting expired rooms:', error);
      return 0;
    });

    // The board: yesterday's counts, then the listings whose life ran out or that were closed more than a day ago.
    await boardDb.recordDailyStats(midnight.getTime() - 86_400_000, Date.now()).catch((error) => console.error('Error recording board stats:', error));
    const deletedListings = await boardDb.deleteExpiredListings(Date.now()).catch((error) => {
      console.error('Error deleting expired listings:', error);
      return 0;
    });

    // Sign-in for /mcp/app: expired codes and tokens, grants with no token left, abandoned client registrations.
    const deletedOAuth = await oauthDb.deleteExpired(Date.now()).catch((error) => {
      console.error('Error deleting expired sign-in records:', error);
      return null;
    });

    return NextResponse.json({
      success: failedCount === 0,
      deletedCount,
      deletedRooms,
      deletedListings,
      deletedOAuth,
      failedCount,
      prunedQuotaRows,
      prunedRateWindows,
      message: `Cleaned up ${deletedCount} expired shares`,
    });
  } catch (error) {
    console.error('Error during cleanup:', error);
    return NextResponse.json(
      { error: 'Failed to cleanup expired shares' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  return runCleanup(request);
}

export async function GET(request: NextRequest) {
  return runCleanup(request);
}

