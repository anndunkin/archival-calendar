import { EventDatabase } from './database';
import {
  CalendarEvent,
  NewEvent,
  DuplicateStrategy,
  ImportSummary,
  ImportFormat,
  FileFacts
} from '../shared/types';
import { missingDetails, dupKey } from '../shared/import/duplicates';

/**
 * Commit parsed events into the database applying the chosen duplicate strategy,
 * and write an import_log entry. Duplicates are matched on subject + start
 * date/time, both against existing rows and within the incoming batch.
 */
export function commitImport(
  db: EventDatabase,
  events: NewEvent[],
  strategy: DuplicateStrategy,
  meta: { filename: string; format: ImportFormat } & FileFacts & {
    from_deleted?: number;
    status?: string;
  }
): ImportSummary {
  const summary: ImportSummary = {
    imported: 0,
    skipped: 0,
    merged: 0,
    failed: 0,
    total: events.length,
    errors: []
  };

  db.transaction(() => {
    const index = new Map<string, CalendarEvent>();
    for (const row of db.list()) index.set(dupKey(row), row);

    for (const candidate of events) {
      try {
        if (!candidate.subject && !candidate.start_date) {
          summary.failed++;
          continue;
        }
        const match = index.get(dupKey(candidate));
        if (match && strategy === 'skip') {
          summary.skipped++;
          continue;
        }
        if (match && strategy === 'merge') {
          const patch = missingDetails(match, candidate);
          if (Object.keys(patch).length === 0) {
            summary.skipped++;
          } else {
            db.update(match.id!, patch);
            Object.assign(match, patch);
            summary.merged++;
          }
          continue;
        }
        const created = db.create({
          ...candidate,
          source_file: candidate.source_file || meta.filename
        });
        index.set(dupKey(candidate), created);
        summary.imported++;
      } catch (err) {
        summary.failed++;
        summary.errors.push(err instanceof Error ? err.message : String(err));
      }
    }
  });

  db.logImport({
    ...meta,
    records_imported: summary.imported,
    total: summary.total,
    duplicates: summary.merged + summary.skipped,
    status: meta.status ?? 'complete',
    imported_at: new Date().toISOString()
  });

  return summary;
}
