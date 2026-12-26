import { BrowserWindow, screen } from 'electron';
import * as path from 'path';
import { fileURLToPath } from 'url';

// The ingested-files list has its own top-level window (no parent), so it stays
// usable while a file picker owned by the main window is open.

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let logWindow: BrowserWindow | null = null;

export function openLogWindow(main: BrowserWindow): BrowserWindow {
  if (logWindow) {
    if (logWindow.isMinimized()) logWindow.restore();
    logWindow.show();
    return logWindow;
  }
  // Against the right edge of the screen the app is on, clear of most of a centred picker.
  const area = screen.getDisplayMatching(main.getBounds()).workArea;
  const width = Math.min(640, Math.max(420, Math.round(area.width * 0.4)));
  const height = Math.min(760, area.height);
  logWindow = new BrowserWindow({
    width,
    height,
    x: area.x + area.width - width,
    y: area.y + Math.round((area.height - height) / 2),
    minWidth: 360,
    minHeight: 300,
    title: 'Ingested Files',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  logWindow.removeMenu();
  logWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), { hash: 'ingest-log' });
  logWindow.on('closed', () => {
    logWindow = null;
  });
  return logWindow;
}

/** Show the list beside a file picker, keeping it in front until a file is chosen. */
export async function withLogWindow<T>(main: BrowserWindow, pick: () => Promise<T>): Promise<T> {
  const list = openLogWindow(main);
  list.setAlwaysOnTop(true);
  try {
    return await pick();
  } finally {
    if (!list.isDestroyed()) list.setAlwaysOnTop(false);
  }
}

export function refreshLogWindow(): void {
  logWindow?.webContents.reload();
}

export function closeLogWindow(): void {
  logWindow?.close();
}
