import { ipcMain, dialog, BrowserWindow } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { EventDatabase } from './database';
import { runPstRead, PstCancelled } from './pst-runner';
import { commitPst, summarizePst, PstFileRead } from './pst-commit';
import { IPC } from '../shared/ipc';
import { PstCommitOptions } from '../shared/types';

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
    const picked = await dialog.showOpenDialog(win, {
      title: 'Import Outlook PST (calendar only)',
      filters: [{ name: 'Outlook data file', extensions: ['pst', 'ost'] }],
      properties: ['openFile', 'multiSelections']
    });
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
      try {
        log(`reading ${name} (${fs.statSync(filePath).size} bytes)`);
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
        log(`finished ${name}: ${read.items.length} calendar items, ${read.failed} unreadable`);
        files.push({ name, ...read });
      } catch (err) {
        if (err instanceof PstCancelled) {
          log(`cancelled ${name}`);
          return null;
        }
        const message = err instanceof Error ? err.message : String(err);
        log(`failed ${name}: ${message}`);
        files.push({
          name, items: [], calendars: [], skippedDeleted: 0, failed: 0, unreadableFolders: [], error: message
        });
      }
    }
    pending = { token: nextToken++, files };
    return summarizePst(pending.token, files);
  });

  ipcMain.handle(IPC.PST_COMMIT, (_e, token: number, options: PstCommitOptions) => {
    if (!pending || pending.token !== token) throw new Error('Choose the PST files again.');
    const result = commitPst(requireDb(), dbPath(), pending.files, options);
    pending = null;
    return result;
  });

  ipcMain.handle(IPC.PST_CANCEL, () => {
    reading?.abort();
    pending = null;
  });
}
