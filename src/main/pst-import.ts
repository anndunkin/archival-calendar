import { ipcMain, dialog, BrowserWindow } from 'electron';
import * as path from 'path';
import { EventDatabase } from './database';
import { readPst } from './pst-reader';
import { commitPst, summarizePst, PstFileRead } from './pst-commit';
import { IPC } from '../shared/ipc';
import { PstCommitOptions } from '../shared/types';

export function registerPstHandlers(
  getWindow: () => BrowserWindow | null,
  requireDb: () => EventDatabase,
  dbPath: () => string | null
): void {
  let pending: { token: number; files: PstFileRead[] } | null = null;
  let nextToken = 1;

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
    for (const [i, filePath] of picked.filePaths.entries()) {
      const name = path.basename(filePath);
      const report = (found: number) =>
        win.webContents.send(IPC.PST_PROGRESS, {
          file: name, index: i + 1, total: picked.filePaths.length, found
        });
      report(0);
      try {
        files.push({ name, ...(await readPst(filePath, report)) });
      } catch (err) {
        files.push({
          name, items: [], skippedDeleted: 0, failed: 0, unreadableFolders: [],
          error: err instanceof Error ? err.message : String(err)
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
    pending = null;
  });
}
