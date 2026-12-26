/** Reads calendar items (only) from an Outlook PST/OST file. Never writes to it. */
import * as path from 'path';
import { PSTFile, PSTFolder } from 'pst-extractor';
import type { PSTAppointment } from 'pst-extractor/dist/PSTAppointment.class';
import { PstItem } from '../shared/import/pst-events';
import './pst-ansi-fix';

export interface PstReadResult {
  items: PstItem[];
  skippedDeleted: number; // calendar items left in Deleted Items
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

/** Attendee names from the recipient table, for files lacking the summary strings. */
function recipients(item: PSTAppointment, type: number): string {
  const names: string[] = [];
  const count = safe(() => item.numberOfRecipients, 0);
  for (let i = 0; i < count; i++) {
    const r = safe(() => item.getRecipient(i), null);
    if (r && safe(() => r.recipientType, 0) === type) {
      const name = text(() => r.displayName) || text(() => r.emailAddress);
      if (name) names.push(name);
    }
  }
  return names.join('; ');
}

export function toPstItem(a: PSTAppointment, sourceFile: string): PstItem {
  const organizer = text(() => a.sentRepresentingName) || text(() => a.senderName);
  const withoutOrganizer = (list: string) =>
    list.split(';').map((s) => s.trim()).filter((s) => s && s !== organizer).join('; ');
  const recurring = safe(() => a.isRecurring, false);
  return {
    subject: text(() => a.subject),
    start: safe(() => a.startTime, null),
    end: safe(() => a.endTime, null),
    allDay: safe(() => a.subType, false),
    location: text(() => a.location),
    description: text(() => a.body),
    category: safe(() => (a.colorCategories ?? []).join('; '), ''),
    organizer,
    required: text(() => a.toAttendees) || withoutOrganizer(recipients(a, 1)),
    optional: text(() => a.ccAttendees) || recipients(a, 2),
    recurrence: recurring ? safe(() => a.recurrenceStructure, null) : null,
    timeZone: recurring ? safe(() => a.timezone, null) : null,
    sourceFile
  };
}

/**
 * Loaded on first use: importing this module before the library's index trips a
 * circular dependency and crashes the app at startup.
 */
function appointmentClass(): typeof PSTAppointment {
  return require('pst-extractor/dist/PSTAppointment.class').PSTAppointment;
}

export async function readPst(
  filePath: string,
  onProgress?: (found: number) => void
): Promise<PstReadResult> {
  const sourceFile = path.basename(filePath);
  const result: PstReadResult = { items: [], skippedDeleted: 0, failed: 0, unreadableFolders: [] };
  const pst = new PSTFile(filePath);
  let visited = 0;

  const walk = async (folder: PSTFolder, deleted: boolean): Promise<void> => {
    const inDeleted = deleted || /^(deleted items|trash)$/i.test(text(() => folder.displayName));
    const kind = text(() => folder.containerClass);
    // Skip mail, contact, task folders. Very old files may leave the class blank.
    if ((!kind || kind.startsWith('IPF.Appointment')) && safe(() => folder.contentCount, 0) > 0) {
      const total = folder.contentCount;
      for (let i = 0; i < total; i++) {
        if (++visited % 100 === 0) {
          onProgress?.(result.items.length);
          await new Promise((resolve) => setImmediate(resolve));
        }
        let child;
        try {
          child = folder.getNextChild();
        } catch {
          result.failed++;
          continue;
        }
        if (!child) break;
        if (!text(() => child.messageClass).startsWith('IPM.Appointment')) continue;
        if (inDeleted) result.skippedDeleted++;
        else {
          // Custom form classes (IPM.Appointment.X) arrive as plain messages.
          const Appointment = appointmentClass();
          if (!(child instanceof Appointment)) Object.setPrototypeOf(child, Appointment.prototype);
          result.items.push(toPstItem(child as PSTAppointment, sourceFile));
        }
      }
    }
    let children: PSTFolder[] = [];
    try {
      children = folder.getSubFolders();
    } catch {
      const name = text(() => folder.displayName);
      // Outlook's virtual search folders hold no items of their own.
      if (!/search|reminders|tracked mail/i.test(name)) result.unreadableFolders.push(name || '(unnamed)');
    }
    for (const sub of children) await walk(sub, inDeleted);
  };

  try {
    await walk(pst.getRootFolder(), false);
  } finally {
    pst.close();
  }
  onProgress?.(result.items.length);
  return result;
}
