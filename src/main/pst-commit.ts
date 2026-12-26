import { EventDatabase } from './database';
import { commitImport } from './import-service';
import { PstReadResult } from './pst-reader';
import { buildPstEvents } from '../shared/import/pst-events';
import { PstCommitOptions, PstResult, PstSummary } from '../shared/types';

export interface PstFileRead extends PstReadResult {
  name: string;
  error?: string;
}

export function summarizePst(token: number, files: PstFileRead[]): PstSummary {
  const all = files.flatMap((f) => f.items);
  const dates = all
    .filter((i) => i.start && i.start.getTime() > 0)
    .map((i) => i.start!.toISOString().slice(0, 10))
    .sort();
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
    firstDate: dates[0] ?? '',
    lastDate: dates[dates.length - 1] ?? ''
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
  for (const file of files) {
    if (!file.items.length) continue;
    const { events, failed } = buildPstEvents(file.items, options);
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
