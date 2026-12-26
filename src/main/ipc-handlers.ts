import { refreshLogWindow, withLogWindow } from './log-window';
import { app, ipcMain, dialog, BrowserWindow } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { EventDatabase } from './database';
import { IPC } from '../shared/ipc';
import { NewEvent, DuplicateStrategy, ImportFormat, FieldMapping, FileFacts } from '../shared/types';
import { detectFormat, parseByFormat, applyMapping } from '../shared/import';
import { commitImport } from './import-service';
import { registerPstHandlers } from './pst-import';
import { hashFile } from './file-hash';
import {
  exportEventsCsv,
  exportEventsIcs,
  exportRecurringCsv,
  exportRecurringIcs
} from '../shared/export';
import { getSettings, setSettings } from './settings';

interface DbHolder {
  db: EventDatabase | null;
  path: string | null;
}

const holder: DbHolder = { db: null, path: null };

// The window loads before the first database is open (the welcome dialog can
// sit for a while), so its first requests wait instead of failing.
let markOpened: () => void;
const opened = new Promise<void>((resolve) => (markOpened = resolve));

export function databaseOpened(): void {
  markOpened();
}

export function getCurrentDb(): DbHolder {
  return holder;
}

function requireDb(): EventDatabase {
  if (!holder.db) throw new Error('No database is open.');
  return holder.db;
}

const IMPORT_FILTERS: Record<Exclude<ImportFormat, 'pst'>, Electron.FileFilter[]> = {
  csv: [{ name: 'CSV', extensions: ['csv'] }],
  ics: [{ name: 'iCalendar', extensions: ['ics', 'ical', 'ifb'] }]
};

// The CSV/ICS file last chosen, so its ingest record can identify it.
let pickedFile: ({ filename: string } & FileFacts) | null = null;

export function registerIpcHandlers(
  getWindow: () => BrowserWindow | null,
  openDatabaseAt: (filePath: string) => void,
  documentsDir: () => string
): void {
  // --- events ---
  ipcMain.handle(IPC.EVENTS_LIST, async () => {
    await opened;
    return requireDb().list();
  });
  ipcMain.handle(IPC.EVENT_GET, (_e, id: number) => requireDb().get(id));
  ipcMain.handle(IPC.EVENTS_BY_DATE, (_e, isoDate: string) => requireDb().byDate(isoDate));
  ipcMain.handle(IPC.EVENTS_CLEAR, () => {
    const removed = requireDb().clearAll();
    refreshLogWindow();
    return removed;
  });

  // --- recurring ---
  ipcMain.handle(IPC.RECURRING_LIST, async () => {
    await opened;
    return requireDb().recurringItems(getSettings().fuzzyRecurring);
  });
  ipcMain.handle(IPC.RECURRING_EXPORT, async (_e, format: 'csv' | 'ics') => {
    const win = getWindow();
    if (!win) return { path: null };
    const result = await dialog.showSaveDialog(win, {
      title: `Export Annual Recurring Events (${format.toUpperCase()})`,
      defaultPath: path.join(documentsDir(), `recurring-events.${format}`),
      filters: [{ name: format.toUpperCase(), extensions: [format] }]
    });
    if (result.canceled || !result.filePath) return { path: null };
    const items = requireDb().recurringItems(getSettings().fuzzyRecurring);
    const content = format === 'csv' ? exportRecurringCsv(items) : exportRecurringIcs(items);
    fs.writeFileSync(result.filePath, content, 'utf-8');
    return { path: result.filePath };
  });

  // --- database ---
  ipcMain.handle(IPC.DB_INFO, async () => {
    await opened;
    return {
      path: holder.path,
      filename: holder.path ? path.basename(holder.path) : null,
      count: holder.db ? holder.db.count() : 0
    };
  });

  ipcMain.handle(IPC.DB_NEW, async () => {
    const win = getWindow();
    if (!win) return { path: null };
    const result = await dialog.showSaveDialog(win, {
      title: 'Create New Database',
      defaultPath: path.join(documentsDir(), 'archive.db'),
      filters: [{ name: 'SQLite Database', extensions: ['db'] }]
    });
    if (result.canceled || !result.filePath) return { path: null };
    if (fs.existsSync(result.filePath)) fs.unlinkSync(result.filePath);
    openDatabaseAt(result.filePath);
    return { path: result.filePath };
  });

  ipcMain.handle(IPC.DB_OPEN, async () => {
    const win = getWindow();
    if (!win) return { path: null };
    const result = await dialog.showOpenDialog(win, {
      title: 'Open Database',
      filters: [{ name: 'SQLite Database', extensions: ['db', 'sqlite'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths[0]) return { path: null };
    openDatabaseAt(result.filePaths[0]);
    return { path: result.filePaths[0] };
  });

  ipcMain.handle(IPC.DB_SAVE_AS, async () => {
    const win = getWindow();
    if (!win || !holder.path) return { path: null };
    const result = await dialog.showSaveDialog(win, {
      title: 'Save Database As',
      defaultPath: path.join(documentsDir(), 'archive-copy.db'),
      filters: [{ name: 'SQLite Database', extensions: ['db'] }]
    });
    if (result.canceled || !result.filePath) return { path: null };
    fs.copyFileSync(holder.path, result.filePath);
    openDatabaseAt(result.filePath);
    return { path: result.filePath };
  });

  // --- import ---
  ipcMain.handle(IPC.IMPORT_PICK, async (_e, format: Exclude<ImportFormat, 'pst'>) => {
    const win = getWindow();
    if (!win) return null;
    const result = await withLogWindow(win, () => dialog.showOpenDialog(win, {
      title: `Import ${format.toUpperCase()}`,
      filters: IMPORT_FILTERS[format],
      properties: ['openFile']
    }));
    if (result.canceled || !result.filePaths[0]) return null;
    const filePath = result.filePaths[0];
    pickedFile = {
      filename: path.basename(filePath),
      path: filePath,
      size: fs.statSync(filePath).size,
      sha256: await hashFile(filePath)
    };
    const detected = format ?? detectFormat(filePath);
    const parsed = parseByFormat(detected, fs.readFileSync(filePath, 'utf-8'));
    return {
      ...parsed,
      filePath,
      filename: path.basename(filePath),
      format: detected
    };
  });

  ipcMain.handle(
    IPC.IMPORT_APPLY_MAPPING,
    (_e, headers: string[], rows: string[][], mapping: FieldMapping) =>
      applyMapping(headers, rows, mapping)
  );

  ipcMain.handle(
    IPC.IMPORT_COMMIT,
    (
      _e,
      events: NewEvent[],
      strategy: DuplicateStrategy,
      meta: { filename: string; format: ImportFormat }
    ) => {
      const summary = commitImport(requireDb(), events, strategy, {
        ...(pickedFile?.filename === meta.filename ? pickedFile : {}),
        ...meta
      });
      refreshLogWindow();
      return summary;
    }
  );

  registerPstHandlers(getWindow, requireDb, () => holder.path, {
    // import.meta.url is left to resolve at runtime (see webpack.main.config.cjs).
    worker: new URL('./pst-worker.mjs', import.meta.url),
    log: path.join(app.getPath('userData'), 'pst-import.log')
  });

  ipcMain.handle(IPC.IMPORT_LOG, () => requireDb().importLog());

  // --- export whole archive ---
  ipcMain.handle(IPC.EXPORT_ALL, async (_e, format: 'csv' | 'ics') => {
    const win = getWindow();
    if (!win) return { path: null };
    const result = await dialog.showSaveDialog(win, {
      title: `Export Archive (${format.toUpperCase()})`,
      defaultPath: path.join(documentsDir(), `archive-export.${format}`),
      filters: [{ name: format.toUpperCase(), extensions: [format] }]
    });
    if (result.canceled || !result.filePath) return { path: null };
    const events = requireDb().list();
    const content = format === 'csv' ? exportEventsCsv(events) : exportEventsIcs(events);
    fs.writeFileSync(result.filePath, content, 'utf-8');
    return { path: result.filePath };
  });

  // --- settings ---
  ipcMain.handle(IPC.SETTINGS_GET, () => getSettings());
  ipcMain.handle(IPC.SETTINGS_SET, (_e, patch) => setSettings(patch));
}
