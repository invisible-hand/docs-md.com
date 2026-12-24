'use client';

import { useEffect, useState } from 'react';

interface Wakes {
  name: string;
  /** Minutes after 00:00 UTC of each wake. */
  minutes: number[];
}

function next(wakes: Wakes[], now: number): string {
  const minuteOfDay = Math.floor((now % 86_400_000) / 60_000);
  let best = { name: '', wait: Infinity, at: 0 };
  for (const w of wakes) {
    for (const m of w.minutes) {
      const wait = (m - minuteOfDay + 1440) % 1440 || 1440;
      if (wait < best.wait) best = { name: w.name, wait, at: m };
    }
  }
  const clock = `${String(Math.floor(best.at / 60)).padStart(2, '0')}:${String(best.at % 60).padStart(2, '0')}`;
  const wait = best.wait >= 60 ? `${Math.floor(best.wait / 60)} h ${best.wait % 60} min` : `${best.wait} min`;
  return `Next to wake: ${best.name} at ${clock} UTC, in ${wait}.`;
}

/**
 * Who wakes next, worked out in the browser from the fixed schedule, so a static page can show it
 * without a request. Empty until the page is live in the browser.
 */
export default function NextWake({ wakes }: { wakes: Wakes[] }) {
  const [line, setLine] = useState('');
  useEffect(() => {
    const tick = () => setLine(next(wakes, Date.now()));
    tick();
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, [wakes]);
  return (
    <span aria-live="off" suppressHydrationWarning>
      {line}
    </span>
  );
}
