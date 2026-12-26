/** Turns calendar items read from a PST into the app's event rows. */
import { NewEvent } from '../types';
import { parseSeries, expandSeries } from './pst-recurrence';

export interface PstItem {
  subject: string;
  start: Date | null; // UTC instant
  end: Date | null;
  allDay: boolean;
  location: string;
  description: string;
  category: string;
  organizer: string;
  required: string;
  optional: string;
  recurrence: Buffer | null; // PidLidAppointmentRecur
  timeZone: Buffer | null; // PidLidTimeZoneStruct
  sourceFile: string;
  calendar: string; // id of the calendar folder it came from
}

export interface PstBuildOptions {
  timeZone: string; // IANA zone used to display times
  throughYear: number; // open-ended series stop at the end of this year
}

const MINUTE = 60000;

const formatters = new Map<string, Intl.DateTimeFormat>();

export function zoneOffset(timeZone: string): (utcMs: number) => number {
  // Creating a formatter is slow and deleted entries are converted one by one.
  let fmt = formatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit'
    });
    formatters.set(timeZone, fmt);
  }
  return (utcMs) => {
    const p: Record<string, number> = {};
    for (const part of fmt.formatToParts(utcMs)) p[part.type] = Number(part.value);
    const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    return Math.round((wall - Math.floor(utcMs / MINUTE) * MINUTE) / MINUTE);
  };
}

/** Date of the nth (5 = last) weekday of a month at the given time, as wall ms. */
function transition(year: number, buf: Buffer, at: number): number {
  const month = buf.readUInt16LE(at + 2);
  const dow = buf.readUInt16LE(at + 4);
  const week = buf.readUInt16LE(at + 6);
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  let day = 1 + ((dow - firstDow + 7) % 7) + (week - 1) * 7;
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  while (day > length) day -= 7;
  return Date.UTC(year, month - 1, day, buf.readUInt16LE(at + 8), buf.readUInt16LE(at + 10));
}

/** Convert a wall-clock time in the series zone (TZSTRUCT) to the display zone. */
function converter(tz: Buffer | null, timeZone: string): (wall: number) => number {
  if (!tz || tz.length < 48) return (w) => w;
  const bias = tz.readInt32LE(0);
  const standard = -(bias + tz.readInt32LE(4));
  const daylight = -(bias + tz.readInt32LE(8));
  const offset = zoneOffset(timeZone);
  const year = new Date().getUTCFullYear();
  const displayStandard = Math.min(offset(Date.UTC(year, 0, 1)), offset(Date.UTC(year, 6, 1)));
  // Same zone family: the stored wall-clock time is already correct, and this
  // avoids errors from daylight-saving rules that changed over the years.
  if (standard === displayStandard) return (w) => w;
  const hasDst = tz.readUInt16LE(16) !== 0 && tz.readUInt16LE(34) !== 0;
  return (wall) => {
    const ms = wall * MINUTE;
    let source = standard;
    if (hasDst) {
      const y = new Date(ms).getUTCFullYear();
      const on = transition(y, tz, 32);
      const off = transition(y, tz, 14);
      if (on < off ? ms >= on && ms < off : ms >= on || ms < off) source = daylight;
    }
    const utc = ms - source * MINUTE;
    return Math.floor(utc / MINUTE) + offset(utc);
  };
}

const iso = (wall: number) => new Date(wall * MINUTE).toISOString();
const dateOf = (wall: number) => iso(wall).slice(0, 10);
const timeOf = (wall: number) => iso(wall).slice(11, 16);

export function buildPstEvents(
  items: PstItem[],
  options: PstBuildOptions
): { events: NewEvent[]; failed: number } {
  const offset = zoneOffset(options.timeZone);
  const horizon = Date.UTC(options.throughYear + 1, 0, 1) / MINUTE;
  const events: NewEvent[] = [];
  let failed = 0;

  for (const item of items) {
    const base: NewEvent = {
      subject: item.subject,
      location: item.location,
      description: item.description,
      category: item.category,
      organizer: item.organizer,
      required_attendees: item.required,
      optional_attendees: item.optional,
      source_file: item.sourceFile
    };
    const row = (start: number, end: number, allDay: boolean, extra?: NewEvent): NewEvent => ({
      ...base,
      ...extra,
      start_date: dateOf(start),
      start_time: allDay ? '' : timeOf(start),
      end_date: dateOf(end),
      end_time: allDay ? '' : timeOf(end),
      all_day: allDay ? 1 : 0
    });

    if (item.recurrence) {
      try {
        const series = parseSeries(item.recurrence);
        const convert = item.allDay ? (w: number) => w : converter(item.timeZone, options.timeZone);
        const yearly = series.frequency === 0x200d ? { rrule: 'FREQ=YEARLY' } : {};
        for (const o of expandSeries(series, horizon)) {
          const ex = o.exception;
          const allDay = ex?.allDay ?? item.allDay;
          events.push(
            row(allDay ? o.start : convert(o.start), allDay ? o.end : convert(o.end), allDay, {
              ...yearly,
              ...(ex?.subject !== undefined && { subject: ex.subject }),
              ...(ex?.location !== undefined && { location: ex.location })
            })
          );
        }
        continue;
      } catch {
        // Unreadable pattern: keep at least the first occurrence below.
        failed++;
      }
    }

    if (!item.start || Number.isNaN(item.start.getTime()) || item.start.getTime() === 0) {
      failed++;
      continue;
    }
    const startUtc = item.start.getTime();
    const endUtc = item.end && item.end.getTime() >= startUtc ? item.end.getTime() : startUtc;
    if (item.allDay) {
      // Stored as local midnight of whoever created it; round to that date.
      const half = 720 * MINUTE;
      events.push(row((startUtc + half) / MINUTE, (endUtc + half) / MINUTE, true));
    } else {
      events.push(
        row(startUtc / MINUTE + offset(startUtc), endUtc / MINUTE + offset(endUtc), false)
      );
    }
  }
  return { events, failed };
}
