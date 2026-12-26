/**
 * Decoder for PidLidAppointmentRecur (MS-OXOCAL 2.2.1.44) and expansion into
 * individual occurrences, including deleted and modified instances.
 *
 * All times are "wall-clock minutes": minutes since 1970-01-01 00:00 in the
 * series' own time zone (no UTC conversion happens here).
 */
export interface SeriesException {
  start: number;
  end: number;
  originalDate: number;
  subject?: string;
  location?: string;
  allDay?: boolean;
}

export interface Series {
  frequency: number; // 0x200A daily .. 0x200D yearly
  patternType: number;
  period: number;
  dayMask: number;
  dayOfMonth: number;
  nth: number;
  endType: number;
  count: number;
  firstDow: number;
  startDate: number;
  endDate: number;
  startOffset: number;
  endOffset: number;
  deleted: number[];
  exceptions: SeriesException[];
}

export interface Occurrence {
  start: number;
  end: number;
  exception?: SeriesException;
}

const EPOCH_1601 = 194074560; // minutes from 1601-01-01 to 1970-01-01
const DAY = 1440;
const END_BY_DATE = 0x2021;
const END_BY_COUNT = 0x2022;
const MAX_OCCURRENCES = 20000;

export function parseSeries(buf: Buffer): Series {
  let pos = 0;
  const u16 = () => { const v = buf.readUInt16LE(pos); pos += 2; return v; };
  const u32 = () => { const v = buf.readUInt32LE(pos); pos += 4; return v; };
  const time = () => u32() - EPOCH_1601;
  const times = () => {
    const n = u32();
    if (n > (buf.length - pos) / 4) throw new Error('Corrupt recurrence data');
    return Array.from({ length: n }, time);
  };

  pos = 4;
  const frequency = u16();
  const patternType = u16();
  pos += 2 + 4; // calendar type, first date time
  const period = u32();
  pos += 4; // sliding flag
  let dayMask = 0;
  let dayOfMonth = 0;
  let nth = 0;
  if (patternType === 1) dayMask = u32();
  else if (patternType === 2 || patternType === 4) dayOfMonth = u32();
  else if (patternType === 3) { dayMask = u32(); nth = u32(); }
  else if (patternType !== 0) throw new Error(`Unsupported recurrence pattern ${patternType}`);
  const endType = u32();
  const count = u32();
  const firstDow = u32();
  const deleted = times();
  times(); // modified instance dates (repeated in the exception records)
  const startDate = time();
  const endDate = time();
  pos += 4; // reader version 2
  const writerVersion2 = u32();
  const startOffset = u32();
  const endOffset = u32();

  const exceptions: SeriesException[] = [];
  const flagsList: number[] = [];
  const exceptionCount = u16();
  const narrow = () => {
    u16();
    const len = u16();
    const s = buf.toString('latin1', pos, pos + len);
    pos += len;
    return s;
  };
  for (let i = 0; i < exceptionCount; i++) {
    const ex: SeriesException = { start: time(), end: time(), originalDate: time() };
    const flags = u16();
    flagsList.push(flags);
    if (flags & 0x0001) ex.subject = narrow();
    if (flags & 0x0002) u32();
    if (flags & 0x0004) u32();
    if (flags & 0x0008) u32();
    if (flags & 0x0010) ex.location = narrow();
    if (flags & 0x0020) u32();
    if (flags & 0x0040) u32();
    if (flags & 0x0080) ex.allDay = u32() !== 0;
    if (flags & 0x0100) u32();
    exceptions.push(ex);
  }

  // Unicode subject/location overrides. Optional: keep the narrow text if absent.
  try {
    const skip = () => { const n = u32(); pos += n; };
    const wide = () => {
      const len = u16() * 2;
      if (pos + len > buf.length) throw new Error('truncated');
      const s = buf.toString('utf16le', pos, pos + len);
      pos += len;
      return s;
    };
    skip();
    for (let i = 0; i < exceptions.length; i++) {
      if (writerVersion2 >= 0x3009) skip();
      skip();
      if (flagsList[i] & 0x0011) {
        pos += 12;
        const subject = flagsList[i] & 0x0001 ? wide() : undefined;
        const location = flagsList[i] & 0x0010 ? wide() : undefined;
        if (subject !== undefined) exceptions[i].subject = subject;
        if (location !== undefined) exceptions[i].location = location;
        skip();
      }
    }
  } catch {
    /* narrow strings already captured */
  }

  return {
    frequency, patternType, period, dayMask, dayOfMonth, nth, endType, count,
    firstDow, startDate, endDate, startOffset, endOffset, deleted, exceptions
  };
}

const dayNumber = (minutes: number) => Math.floor(minutes / DAY);
const weekday = (day: number) => (((day + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday

/** Pattern dates (as day numbers) in ascending order, unbounded. */
function* patternDays(s: Series): Generator<number> {
  const first = dayNumber(s.startDate);
  if (s.patternType === 0) {
    const step = Math.max(1, Math.round(s.period / DAY));
    for (let d = first; ; d += step) yield d;
  }
  if (s.patternType === 1) {
    if (!(s.dayMask & 0x7f)) return;
    const weekStart = first - ((weekday(first) - s.firstDow + 7) % 7);
    for (let w = weekStart; ; w += 7 * Math.max(1, s.period)) {
      for (let i = 0; i < 7; i++) {
        const d = w + i;
        if (d >= first && s.dayMask & (1 << weekday(d))) yield d;
      }
    }
  }
  const start = new Date(first * DAY * 60000);
  const step = Math.max(1, s.period);
  for (let m = start.getUTCFullYear() * 12 + start.getUTCMonth(); m < 2200 * 12; m += step) {
    const year = Math.floor(m / 12);
    const month = m % 12;
    const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const base = Date.UTC(year, month, 1) / (DAY * 60000);
    let d: number | undefined;
    if (s.patternType === 3) {
      const matches: number[] = [];
      for (let i = 0; i < length; i++) if (s.dayMask & (1 << weekday(base + i))) matches.push(base + i);
      d = s.nth >= 5 ? matches[matches.length - 1] : matches[s.nth - 1];
    } else {
      d = base + Math.min(s.patternType === 4 ? length : s.dayOfMonth, length) - 1;
    }
    if (d !== undefined && d >= first) yield d;
  }
}

/**
 * Expand a series. `horizon` (wall-clock minutes, exclusive) only limits series
 * that have no end date.
 */
export function expandSeries(s: Series, horizon: number): Occurrence[] {
  const removed = new Set(s.deleted.map(dayNumber));
  const duration = Math.max(0, s.endOffset - s.startOffset);
  const out: Occurrence[] = [];
  let n = 0;
  for (const d of patternDays(s)) {
    if (s.endType === END_BY_COUNT) {
      if (n >= s.count) break;
    } else if (s.endType === END_BY_DATE) {
      if (d > dayNumber(s.endDate)) break;
    } else if (d * DAY >= horizon) break;
    if (++n > MAX_OCCURRENCES) break;
    if (removed.has(d)) continue;
    const start = d * DAY + s.startOffset;
    out.push({ start, end: start + duration });
  }
  for (const ex of s.exceptions) out.push({ start: ex.start, end: ex.end, exception: ex });
  return out.sort((a, b) => a.start - b.start);
}
