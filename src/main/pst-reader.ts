/** Reads calendar items (only) from an Outlook PST/OST file. Never writes to it. */
import * as path from 'path';
import { PSTFile, PSTFolder } from 'pst-extractor';
import type { PSTAppointment } from 'pst-extractor/dist/PSTAppointment.class';
import { PstItem } from '../shared/import/pst-events';
import { htmlToText, rtfToText } from '../shared/import/body-text';
import './pst-ansi-fix';
import './pst-read-cache';

export interface PstFolderInfo {
  id: string; // position in the folder tree, e.g. root/0/1
  name: string;
  parent: string;
}

export interface PstReadResult {
  items: PstItem[];
  calendars: PstFolderInfo[]; // folders that held at least one item
  deletedItems: PstItem[]; // calendar items found in Deleted Items, for review
  failed: number;
  unreadableFolders: string[];
}

const safe = <T>(read: () => T, fallback: T): T => {
  try {
    return read() ?? fallback;
  } catch {
    return fallback;
  }
};
const text = (read: () => string) => safe(read, '').replace(/\0/g, '').trim();

/** Meeting invitations often keep their notes only as HTML or RTF. */
const notes = (a: PSTAppointment): string =>
  text(() => a.body) || safe(() => htmlToText(a.bodyHTML), '') || safe(() => rtfToText(a.bodyRTF), '');

/**
 * Attendee names by type (1 required, 2 optional) from the recipient table, for
 * files lacking the summary strings. The library reloads the whole table on
 * every getRecipient call, which took half a minute on large meetings, so the
 * table is loaded once here.
 */
function recipients(item: PSTAppointment): Record<number, string[]> {
  const names: Record<number, string[]> = { 1: [], 2: [] };
  const count = safe(() => item.numberOfRecipients, 0);
  const table = (item as unknown as { recipientTable?: { getItems(): unknown[] } }).recipientTable;
  if (!count || !table) return names;
  const load = table.getItems.bind(table);
  let rows: unknown[] | undefined;
  table.getItems = () => (rows ??= load());
  for (let i = 0; i < count; i++) {
    const r = safe(() => item.getRecipient(i), null);
    const list = r && names[safe(() => r.recipientType, 0)];
    if (r && list) {
      const name = text(() => r.displayName) || text(() => r.emailAddress);
      if (name) list.push(name);
    }
  }
  return names;
}

export function toPstItem(a: PSTAppointment, sourceFile: string, calendar = ''): PstItem {
  const organizer = text(() => a.sentRepresentingName) || text(() => a.senderName);
  let required = text(() => a.toAttendees);
  let optional = text(() => a.ccAttendees);
  if (!required || !optional) {
    const table = recipients(a);
    required ||= table[1].filter((n) => n !== organizer).join('; ');
    optional ||= table[2].join('; ');
  }
  const recurring = safe(() => a.isRecurring, false);
  return {
    subject: text(() => a.subject),
    start: safe(() => a.startTime, null),
    end: safe(() => a.endTime, null),
    allDay: safe(() => a.subType, false),
    location: text(() => a.location),
    description: notes(a),
    category: safe(() => (a.colorCategories ?? []).join('; '), ''),
    organizer,
    required,
    optional,
    recurrence: recurring ? safe(() => a.recurrenceStructure, null) : null,
    timeZone: recurring ? safe(() => a.timezone, null) : null,
    sourceFile,
    calendar
  };
}

/**
 * Loaded on first use: importing this module before the library's index trips a
 * circular dependency and crashes the app at startup.
 */
function appointmentClass(): typeof PSTAppointment {
  return require('pst-extractor/dist/PSTAppointment.class').PSTAppointment;
}

/** Reported before each operation that could jam on a damaged file. */
export interface PstStep {
  key: string; // stable across re-reads, so a jamming step can be skipped
  folder: string;
  item: number; // 1-based position in the folder; 0 while listing subfolders
  checked: number;
  found: number;
}

export async function readPst(
  filePath: string,
  onStep?: (step: PstStep) => void,
  skip: ReadonlySet<string> = new Set()
): Promise<PstReadResult> {
  const sourceFile = path.basename(filePath);
  const result: PstReadResult = { items: [], calendars: [], deletedItems: [], failed: 0, unreadableFolders: [] };
  const pst = new PSTFile(filePath);
  let visited = 0;

  const walk = (folder: PSTFolder, deleted: boolean, id: string, parent: string): void => {
    const name = text(() => folder.displayName) || '(top)';
    const step = (key: string, item: number) =>
      onStep?.({ key, folder: name, item, checked: visited, found: result.items.length + result.deletedItems.length });
    step(`${id}#open`, 0);
    const inDeleted = deleted || /^(deleted items|trash)$/i.test(text(() => folder.displayName));
    const kind = text(() => folder.containerClass);
    // Skip mail, contact, task folders. Very old files may leave the class blank.
    // Deleted Items is usually a mail folder but can hold deleted appointments.
    if ((inDeleted || !kind || kind.startsWith('IPF.Appointment')) && safe(() => folder.contentCount, 0) > 0) {
      const total = folder.contentCount;
      for (let i = 0; i < total; i++) {
        const key = `${id}#${i}`;
        if (skip.has(key)) {
          result.failed++;
          try {
            folder.moveChildCursorTo(i + 1);
            continue;
          } catch {
            break;
          }
        }
        step(key, i + 1);
        visited++;
        let child;
        try {
          child = folder.getNextChild();
        } catch {
          result.failed++;
          continue;
        }
        if (!child) break;
        if (!text(() => child.messageClass).startsWith('IPM.Appointment')) continue;
        // Custom form classes (IPM.Appointment.X) arrive as plain messages.
        const Appointment = appointmentClass();
        if (!(child instanceof Appointment)) Object.setPrototypeOf(child, Appointment.prototype);
        if (inDeleted) {
          result.deletedItems.push(toPstItem(child as PSTAppointment, sourceFile, id));
          continue;
        }
        if (result.calendars[result.calendars.length - 1]?.id !== id) {
          result.calendars.push({ id, name, parent });
        }
        result.items.push(toPstItem(child as PSTAppointment, sourceFile, id));
      }
    }
    let children: PSTFolder[] = [];
    try {
      if (skip.has(`${id}#folders`)) throw new Error('skipped');
      step(`${id}#folders`, 0);
      children = folder.getSubFolders();
    } catch {
      // Outlook's virtual search folders hold no items of their own.
      if (!/search|reminders|tracked mail/i.test(name)) result.unreadableFolders.push(name || '(unnamed)');
    }
    children.forEach((sub, n) => {
      if (!skip.has(`${id}/${n}#open`)) walk(sub, inDeleted, `${id}/${n}`, name);
      else result.unreadableFolders.push(`${name} (subfolder ${n + 1})`);
    });
  };

  try {
    walk(pst.getRootFolder(), false, 'root', '');
  } finally {
    pst.close();
  }
  return result;
}
