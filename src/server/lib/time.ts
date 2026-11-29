import { DateTime, Interval } from "luxon";

/**
 * Subtracts a list of busy intervals from a list of open availability windows.
 * Handles partial overlaps, full containment, touching boundaries, and multiple splits.
 */
export function subtractIntervals(
  windows: Interval[],
  busy: Interval[]
): Interval[] {
  let result = windows.filter((w) => w.isValid && w.start && w.end && w.end > w.start);

  for (const b of busy) {
    if (!b.isValid || !b.start || !b.end || b.end <= b.start) continue;
    const next: Interval[] = [];
    for (const w of result) {
      if (!w.overlaps(b)) {
        next.push(w);
        continue;
      }
      // Left remainder
      if (w.start! < b.start!) {
        next.push(Interval.fromDateTimes(w.start!, b.start!));
      }
      // Right remainder
      if (b.end! < w.end!) {
        next.push(Interval.fromDateTimes(b.end!, w.end!));
      }
    }
    result = next;
  }

  return result;
}

export function toLocalDate(isoUtc: string, timezone: string): string {
  return DateTime.fromISO(isoUtc, { zone: "utc" }).setZone(timezone).toISODate()!;
}

export function normalizeUtcIso(iso: string): string {
  return DateTime.fromISO(iso).toUTC().toISO()!;
}

export function formatClinicTime(isoUtc: string, timezone: string): string {
  return DateTime.fromISO(isoUtc, { zone: "utc" })
    .setZone(timezone)
    .toFormat("ccc d LLL, h:mm a");
}
