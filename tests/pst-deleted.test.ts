import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import Database from 'better-sqlite3';
import { EventDatabase } from '../src/main/database';
import { commitPst, reviewDeleted, PstFileRead } from '../src/main/pst-commit';
import { hashFile } from '../src/main/file-hash';

const item = (subject: string, start: string, calendar = 'root/0') => ({
  subject, start: new Date(start), end: new Date(start), allDay: false, location: '', description: '',
  category: '', organizer: '', required: '', optional: '', recurrence: null, timeZone: null,
  sourceFile: 'a.pst', calendar
});
const file = (): PstFileRead => ({
  name: 'a.pst', failed: 0, unreadableFolders: [],
  facts: { path: '/x/a.pst', size: 10, sha256: 'abc' },
  calendars: [{ id: 'root/0', name: 'Calendar', parent: 'Top' }],
  items: [item('Budget review', '2009-03-02T15:00:00Z'), item('Weekly sync', '2009-03-10T15:00:00Z')],
  deletedItems: [
    item('Budget review', '2009-03-02T15:00:00Z', 'd'), // copy of a kept entry
    item('Canceled: Budget review', '2009-03-02T18:00:00Z', 'd'), // same title and day
    item('Board dinner', '2010-05-01T22:00:00Z', 'd'),
    item('Board dinner', '2010-05-01T22:00:00Z', 'd'), // repeated in the trash
    item('Canceled: Site visit', '2010-06-01T15:00:00Z', 'd'),
    item('Weekly sync', '2009-03-12T15:00:00Z', 'd') // moved two days
  ]
});
const options = { strategy: 'merge' as const, timeZone: 'America/New_York', throughYear: 2019, calendars: ['0:root/0'] };

describe('Deleted Items review and ingest log', () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'del-')); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('offers only what is not already kept, flagging cancellations and moves', () => {
    const db = new EventDatabase(path.join(dir, 'a.db'));
    const found = reviewDeleted(db, [file()], options);
    expect(found.map((c) => [c.subject, c.note])).toEqual([
      ['Weekly sync', 'moved'], ['Board dinner', ''], ['Canceled: Site visit', 'cancelled']
    ]);
    expect(db.count()).toBe(0); // reviewing saves nothing
    db.close();
  });

  it('saves only the ticked entries and logs the file once', () => {
    const db = new EventDatabase(path.join(dir, 'b.db'));
    const dinner = reviewDeleted(db, [file()], options).find((c) => c.subject === 'Board dinner')!;
    commitPst(db, null, [file()], { ...options, deleted: [dinner.id] });
    expect(db.list().map((e) => [e.subject, e.source_file])).toEqual([
      ['Budget review', 'a.pst'], ['Weekly sync', 'a.pst'], ['Board dinner', 'a.pst (Deleted Items)']
    ]);
    expect(db.importLog()).toHaveLength(1);
    expect(db.importLog()[0]).toMatchObject({
      filename: 'a.pst', size: 10, sha256: 'abc', total: 3, records_imported: 3,
      duplicates: 0, from_deleted: 1, status: 'complete'
    });
    expect(reviewDeleted(db, [file()], options).map((c) => c.subject)).not.toContain('Board dinner');
    expect(db.findImport('renamed.pst', 'abc')).toMatchObject({ filename: 'a.pst', sameContent: true });
    expect(db.findImport('a.pst', 'other')).toBeNull();
    db.clearAll();
    expect(db.findImport('a.pst', 'abc')).toBeNull();
    expect(db.importLog()[0].status).toBe('events cleared');
    db.close();
  });

  it('upgrades a 1.4.0 log without losing rows', () => {
    const dbPath = path.join(dir, 'old.db');
    const old = new Database(dbPath);
    old.exec(`CREATE TABLE import_log (id INTEGER PRIMARY KEY AUTOINCREMENT, filename TEXT, format TEXT,
      records_imported INTEGER, imported_at TEXT);
      INSERT INTO import_log (filename, format, records_imported, imported_at)
      VALUES ('old.pst', 'pst', 7, '2026-12-26T01:00:00Z');`);
    old.close();
    const db = new EventDatabase(dbPath);
    expect(db.importLog()[0]).toMatchObject({ filename: 'old.pst', records_imported: 7, size: null });
    expect(db.findImport('old.pst', 'abc')).toMatchObject({ sameContent: false });
    db.close();
  });

  it('hashes by content', async () => {
    const one = path.join(dir, 'one');
    fs.writeFileSync(one, 'abc');
    expect(await hashFile(one)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
