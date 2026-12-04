const minute = 60_000;
const dayMs = 24 * 60 * minute;
export const parkedCheckAt = Number.MAX_SAFE_INTEGER;

export function localClock(timeZone: string, now = new Date()) {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return { day: values.year + '-' + values.month + '-' + values.day, time: values.hour + ':' + values.minute };
}

const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export function dueDay(timeZone: string, scheduledTime: string, now: Date): string | null {
  const current = localClock(timeZone, now);
  const scheduled = minuteOfDay(scheduledTime);
  const elapsed = minuteOfDay(current.time) - scheduled;
  if (elapsed >= 0 && elapsed <= 29) return current.day;
  if (elapsed + 1440 <= 29 && elapsed < 0) {
    const earlier = localClock(timeZone, new Date(now.getTime() - 29 * minute));
    if (earlier.day !== current.day && minuteOfDay(earlier.time) <= scheduled) return earlier.day;
  }
  return null;
}

export function nextReminderCheck(timeZone: string, time: string, now: number, lastDay: string | null): number {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || typeof timeZone !== 'string') return parkedCheckAt;
  try {
    const rounded = Math.floor(now / minute) * minute;
    const due = dueDay(timeZone, time, new Date(rounded));
    if (due && (!lastDay || due > lastDay)) return rounded;
    const current = localClock(timeZone, new Date(rounded));
    const localEpoch = Date.parse(current.day + 'T00:00:00Z');
    const offsetAt = (timestamp: number) => {
      const local = localClock(timeZone, new Date(timestamp));
      return Date.parse(local.day + 'T' + local.time + ':00Z') - timestamp;
    };
    const offsets = new Set<number>();
    const transitions: number[] = [];
    // Gather both UTC offsets around a timezone change (including fractional-hour transitions).
    let previous = rounded;
    let priorOffset = offsetAt(previous);
    offsets.add(priorOffset);
    for (let hours = 6; hours <= 72; hours += 6) {
      const timestamp = rounded + hours * 60 * minute;
      const offset = offsetAt(timestamp);
      offsets.add(offset);
      if (offset !== priorOffset) {
        let low = previous, high = timestamp;
        while (high - low > minute) {
          const middle = Math.floor((low + high) / (2 * minute)) * minute;
          if (offsetAt(middle) === priorOffset) low = middle; else high = middle;
        }
        transitions.push(high);
      }
      previous = timestamp;
      priorOffset = offset;
    }
    let next = parkedCheckAt;
    for (let d = 0; d <= 2; d++) {
      const dayStart = localEpoch + d * dayMs;
      const day = new Date(dayStart).toISOString().slice(0, 10);
      if (lastDay && day <= lastDay) continue;
      for (const offset of offsets) {
        const candidate = dayStart + minuteOfDay(time) * minute - offset;
        if (candidate <= rounded || candidate >= next) continue;
        const local = localClock(timeZone, new Date(candidate));
        if (local.day === day && local.time === time) next = candidate;
      }
    }
    // If the chosen local minute disappears in spring, keep the existing grace window.
    for (const candidate of transitions) {
      if (candidate <= rounded || candidate >= next) continue;
      const day = dueDay(timeZone, time, new Date(candidate));
      if (day && (!lastDay || day > lastDay)) next = candidate;
    }
    return next;
  } catch { return parkedCheckAt; }
}
