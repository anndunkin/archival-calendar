import { EventDatabase } from './database';
import { commitImport } from './import-service';
import { PstReadResult } from './pst-reader';
import { buildPstEvents } from '../shared/import/pst-events';
import { PstCalendar, PstCommitOptions, PstResult, PstSummary } from '../shared/types';

export interface PstFileRead extends PstReadResult {
  name: string;
  error?: string;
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
      error: f.error
    })),
    appointments: all.length,
    series: all.filter((i) => i.recurrence).length,
    skippedDeleted: files.reduce((n, f) => n + f.skippedDeleted, 0),
    unreadable: files.reduce((n, f) => n + f.failed, 0),
    unreadableFolders: files.flatMap((f) => f.unreadableFolders.map((n) => `${f.name}: ${n}`)),
    calendars: listCalendars(files),
    ...dateRange(all)
  };
}

/** Back up the database, then add each file's events. */
export function commitPst(
  db: EventDatabase,
  dbPath: string | null,
  files: PstFileRead[],
  options: PstCommitOptions
): PstResult {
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
    const items = file.items.filter((i) => chosen.has(calendarKey(fileIndex, i.calendar)));
    if (!items.length) continue;
    const { events, failed } = buildPstEvents(items, options);
    const s = commitImport(db, events, options.strategy, { filename: file.name, format: 'pst' });
    total.imported += s.imported;
    total.skipped += s.skipped;
    total.merged += s.merged;
    total.failed += s.failed + failed;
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
