import { refreshLogWindow, withLogWindow } from './log-window';
import { ipcMain, dialog, BrowserWindow } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { EventDatabase } from './database';
import { runPstRead, PstCancelled } from './pst-runner';
import { commitPst, reviewDeleted, summarizePst, PstFileRead, noCalendarStatus } from './pst-commit';
import { hashFile } from './file-hash';
import { IPC } from '../shared/ipc';
import { PstCommitOptions, FileCheck, FileFacts, PreviousIngest } from '../shared/types';

export function registerPstHandlers(
  getWindow: () => BrowserWindow | null,
  requireDb: () => EventDatabase,
  dbPath: () => string | null,
  paths: { worker: URL; log: string }
): void {
  let pending: { token: number; files: PstFileRead[] } | null = null;
  let nextToken = 1;
  let reading: AbortController | null = null;
  // Folder names and positions only: no subjects or other content.
  const log = (line: string) => {
    try {
      fs.appendFileSync(paths.log, `${new Date().toISOString()} ${line}\n`);
    } catch {
      /* logging must never stop an import */
    }
  };

  ipcMain.handle(IPC.PST_PICK, async () => {
    const win = getWindow();
    if (!win) return null;
    const picked = await withLogWindow(win, () => dialog.showOpenDialog(win, {
      title: 'Import Outlook PST or OST (calendar only)',
      filters: [{ name: 'Outlook data file', extensions: ['pst', 'ost'] }],
      properties: ['openFile', 'multiSelections']
    }));
    if (picked.canceled || !picked.filePaths.length) return null;
    const files: PstFileRead[] = [];
    reading = new AbortController();
    const { signal } = reading;
    for (const [i, filePath] of picked.filePaths.entries()) {
      const name = path.basename(filePath);
      const progress = { file: name, index: i + 1, total: picked.filePaths.length };
      let sentAt = 0;
      const send = (folder: string, checked: number, found: number, skipped: number) =>
        win.webContents.send(IPC.PST_PROGRESS, { ...progress, folder, checked, found, skipped });
      send('', 0, 0, 0);
      let facts: FileFacts = { path: filePath };
      let previous: PreviousIngest | null = null;
      try {
        const size = fs.statSync(filePath).size;
        log(`reading ${name} (${size} bytes)`);
        const sha256 = await hashFile(filePath, signal, (done) => {
          if (Date.now() - sentAt < 250) return;
          sentAt = Date.now();
          send(`checking the file (${Math.floor((100 * done) / (size || 1))}%)`, 0, 0, 0);
        });
        facts = { path: filePath, size, sha256 };
        previous = requireDb().findImport(name, sha256);
        const read = await runPstRead({
          workerPath: paths.worker,
          filePath,
          signal,
          onStep: (step, skipped) => {
            if (Date.now() - sentAt < 250) return;
            sentAt = Date.now();
            send(step.folder, step.checked, step.found, skipped);
          },
          onStall: (step) => log(`no response: folder "${step.folder}" item ${step.item}; skipping`)
        });
        log(`finished ${name}: ${read.items.length} calendar items, ${read.deletedItems.length} deleted, ${read.failed} unreadable`);
        const status = noCalendarStatus(read);
        if (status) {
          requireDb().logImport({
            ...facts, filename: name, format: 'pst', records_imported: 0, total: 0, duplicates: 0,
            from_deleted: 0, status, imported_at: new Date().toISOString()
          });
        }
        files.push({ name, facts, previous, ...read });
      } catch (err) {
        if (err instanceof PstCancelled || signal.aborted) {
          log(`cancelled ${name}`);
          return null;
        }
        const message = err instanceof Error ? err.message : String(err);
        log(`failed ${name}: ${message}`);
        requireDb().logImport({
          ...facts, filename: name, format: 'pst', records_imported: 0, status: 'failed',
          imported_at: new Date().toISOString()
        });
        files.push({
          name, items: [], calendars: [], deletedItems: [], failed: 0, unreadableFolders: [], error: message
        });
      }
    }
    refreshLogWindow(); // failed and no-calendar files are logged as they are read
    pending = { token: nextToken++, files };
    return summarizePst(pending.token, files);
  });

  ipcMain.handle(IPC.PST_REVIEW, (_e, token: number, options: PstCommitOptions) => {
    if (!pending || pending.token !== token) throw new Error('Choose the PST files again.');
    return reviewDeleted(requireDb(), pending.files, options);
  });

  ipcMain.handle(IPC.INGEST_CHECK, async (event): Promise<FileCheck[] | null> => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return null;
    const picked = await dialog.showOpenDialog(win, {
      title: 'Check whether files were already ingested',
      filters: [{ name: 'Calendar files', extensions: ['pst', 'ost', 'csv', 'ics'] }],
      properties: ['openFile', 'multiSelections']
    });
    if (picked.canceled) return null;
    const out: FileCheck[] = [];
    for (const filePath of picked.filePaths) {
      const name = path.basename(filePath);
      try {
        const size = fs.statSync(filePath).size;
        const sha256 = await hashFile(filePath);
        out.push({ name, size, previous: requireDb().findImport(name, sha256) });
      } catch (err) {
        out.push({ name, size: 0, previous: null, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return out;
  });

  ipcMain.handle(IPC.PST_COMMIT, (_e, token: number, options: PstCommitOptions) => {
    if (!pending || pending.token !== token) throw new Error('Choose the PST files again.');
    const result = commitPst(requireDb(), dbPath(), pending.files, options);
    pending = null;
    refreshLogWindow();
    return result;
  });

  ipcMain.handle(IPC.PST_CANCEL, () => {
    reading?.abort();
    pending = null;
  });
}
