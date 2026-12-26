import { EventDatabase } from './database';
import { commitImport } from './import-service';
import { PstReadResult } from './pst-reader';
import { buildPstEvents, PstBuildOptions, PstItem } from '../shared/import/pst-events';
import {
  DeletedCandidate, FileFacts, NewEvent, PreviousIngest, PstCalendar, PstCommitOptions, PstResult, PstSummary
} from '../shared/types';

export interface PstFileRead extends PstReadResult {
  name: string;
  error?: string;
  facts?: FileFacts;
  previous?: PreviousIngest | null;
}

/**
 * The log record for a file that opened but holds no calendar entries, so it
 * is not tried again. Null when it holds any, including deleted ones.
 */
export function noCalendarStatus(read: PstReadResult): string | null {
  if (read.items.length || read.deletedItems.length) return null;
  const unread = [...read.unreadableFolders];
  if (read.failed) unread.push(`${read.failed} ${read.failed === 1 ? 'entry' : 'entries'}`);
  return unread.length
    ? `no calendar entries (partly unreadable: ${unread.join(', ')})`
    : 'no calendar entries';
}

const calendarKey = (fileIndex: number, id: string) => `${fileIndex}:${id}`;

function dateRange(items: PstFileRead['items']): { firstDate: string; lastDate: string } {
  const dates = items
    // Birthdays without a year are stored as 1604.
    .filter((i) => i.start && i.start.getUTCFullYear() >= 1900)
    .map((i) => i.start!.toISOString().slice(0, 10))
    .sort();
  return { firstDate: dates[0] ?? '', lastDate: dates[dates.length - 1] ?? '' };
}

/** One row per calendar folder, marking each file's main "Calendar". */
function listCalendars(files: PstFileRead[]): PstCalendar[] {
  return files.flatMap((file, fileIndex) => {
    const depth = (id: string) => id.split('/').length;
    const named = file.calendars.filter((c) => c.name.toLowerCase() === 'calendar');
    const top = Math.min(...named.map((c) => depth(c.id)));
    return file.calendars.map((c) => {
      const items = file.items.filter((i) => i.calendar === c.id);
      const shared = file.calendars.filter((o) => o.name === c.name).length > 1;
      return {
        key: calendarKey(fileIndex, c.id),
        file: file.name,
        name: shared && c.parent ? `${c.name} (in ${c.parent})` : c.name,
        count: items.length,
        series: items.filter((i) => i.recurrence).length,
        ...dateRange(items),
        own: file.calendars.length === 1 || (named.includes(c) && depth(c.id) === top)
      };
    });
  });
}

export function summarizePst(token: number, files: PstFileRead[]): PstSummary {
  const all = files.flatMap((f) => f.items);
  return {
    token,
    files: files.map((f) => ({
      name: f.name,
      appointments: f.items.length,
      series: f.items.filter((i) => i.recurrence).length,
      error: f.error,
      noCalendar: f.error ? undefined : noCalendarStatus(f) ?? undefined,
      previous: f.previous
    })),
    appointments: all.length,
    series: all.filter((i) => i.recurrence).length,
    deleted: files.reduce((n, f) => n + f.deletedItems.length, 0),
    unreadable: files.reduce((n, f) => n + f.failed, 0),
    unreadableFolders: files.flatMap((f) => f.unreadableFolders.map((n) => `${f.name}: ${n}`)),
    calendars: listCalendars(files),
    ...dateRange(all)
  };
}

const chosenItems = (file: PstFileRead, fileIndex: number, chosen: Set<string>): PstItem[] =>
  file.items.filter((i) => chosen.has(calendarKey(fileIndex, i.calendar)));

const PREFIXES = /^((cancell?ed|updated|copy|fw|fwd|re)\s*:\s*)+/;
const plainSubject = (subject = '') =>
  subject.trim().toLowerCase().replace(PREFIXES, '').replace(/\s+/g, ' ');
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

type Candidate = DeletedCandidate & { fileIndex: number; events: NewEvent[] };

/**
 * Deleted Items entries that are not already kept, matched on title and date
 * against the database and the calendars chosen for this import.
 */
function findCandidates(
  db: EventDatabase,
  files: PstFileRead[],
  options: PstBuildOptions & { calendars: string[] }
): Candidate[] {
  const chosen = new Set(options.calendars);
  const days = new Map<string, number[]>(); // title -> days it is kept on
  const seen = new Set<string>();
  const keep = (e: NewEvent) => {
    const title = plainSubject(e.subject);
    seen.add(`${title}|${e.start_date}`);
    const list = days.get(title);
    if (list) list.push(dayNumber(e.start_date!));
    else days.set(title, [dayNumber(e.start_date!)]);
  };
  db.list().forEach(keep);
  files.forEach((file, i) => buildPstEvents(chosenItems(file, i, chosen), options).events.forEach(keep));

  const found: Candidate[] = [];
  files.forEach((file, fileIndex) => {
    file.deletedItems.forEach((item, itemIndex) => {
      const events = buildPstEvents([item], options)
        .events.filter((e) => {
          const key = `${plainSubject(e.subject)}|${e.start_date}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((e) => ({ ...e, source_file: `${file.name} (Deleted Items)` }));
      if (!events.length) return;
      const dates = events.map((e) => e.start_date!).sort();
      const title = plainSubject(item.subject);
      const cancelled = /^(\w+\s*:\s*)*cancell?ed\s*:/i.test(item.subject);
      const moved =
        events.length === 1 &&
        !!title &&
        (days.get(title) ?? []).some((d) => Math.abs(d - dayNumber(dates[0])) <= 14);
      found.push({
        id: `${fileIndex}:${itemIndex}`,
        fileIndex,
        events,
        file: file.name,
        subject: item.subject,
        location: item.location,
        organizer: item.organizer,
        attendees: [item.required, item.optional].filter(Boolean).join('; '),
        firstDate: dates[0],
        lastDate: dates[dates.length - 1],
        time: events[0].start_time ?? '',
        count: events.length,
        note: cancelled ? 'cancelled' : moved ? 'moved' : events.length > 1 ? 'series' : ''
      });
    });
  });
  return found.sort((a, b) => a.firstDate.localeCompare(b.firstDate) || a.time.localeCompare(b.time));
}

export function reviewDeleted(
  db: EventDatabase,
  files: PstFileRead[],
  options: PstBuildOptions & { calendars: string[] }
): DeletedCandidate[] {
  return findCandidates(db, files, options).map(({ events: _e, fileIndex: _f, ...c }) => c);
}

/** Back up the database, then add each file's events. */
export function commitPst(
  db: EventDatabase,
  dbPath: string | null,
  files: PstFileRead[],
  options: PstCommitOptions
): PstResult {
  const wanted = new Set(options.deleted ?? []);
  // Worked out before anything is written, so it matches what was reviewed.
  const restored = wanted.size
    ? findCandidates(db, files, options).filter((c) => wanted.has(c.id))
    : [];
  let backupPath: string | null = null;
  if (dbPath && db.count() > 0) {
    backupPath = `${dbPath}.before-pst-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    db.backupTo(backupPath);
  }
  const total: PstResult = {
    imported: 0, skipped: 0, merged: 0, failed: 0, total: 0, errors: [],
    firstDate: '', lastDate: '', backupPath
  };
  const chosen = new Set(options.calendars);
  for (const [fileIndex, file] of files.entries()) {
    const items = chosenItems(file, fileIndex, chosen);
    const extra = restored.filter((c) => c.fileIndex === fileIndex).flatMap((c) => c.events);
    if (!items.length && !extra.length) continue;
    const built = buildPstEvents(items, options);
    const events = [...built.events, ...extra];
    const unreadable = file.failed + built.failed;
    const s = commitImport(db, events, options.strategy, {
      ...file.facts,
      filename: file.name,
      format: 'pst',
      from_deleted: extra.length,
      status: unreadable ? `complete, ${unreadable} unreadable` : 'complete'
    });
    total.imported += s.imported;
    total.skipped += s.skipped;
    total.merged += s.merged;
    total.failed += s.failed + built.failed;
    total.total += s.total;
    total.errors.push(...s.errors);
    for (const e of events) {
      const d = e.start_date!;
      if (!total.firstDate || d < total.firstDate) total.firstDate = d;
      if (d > total.lastDate) total.lastDate = d;
    }
  }
  return total;
}
