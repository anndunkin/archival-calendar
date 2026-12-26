import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { EventDatabase } from '../src/main/database';
import { commitPst, PstFileRead } from '../src/main/pst-commit';

const file = (name: string, over = {}): PstFileRead => ({
  name, skippedDeleted: 0, failed: 0, unreadableFolders: [],
  items: [{
    subject: 'Staff meeting', start: new Date('2001-06-04T14:00:00Z'), end: new Date('2001-06-04T15:00:00Z'),
    allDay: false, location: 'Room 2', description: '', category: '', organizer: 'Pat',
    required: '', optional: '', recurrence: null, timeZone: null, sourceFile: name, ...over
  }]
});
const options = { strategy: 'merge' as const, timeZone: 'America/New_York', throughYear: 2019 };

describe('commitPst', () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pst-')); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('merges blanks without overwriting, across files, after a backup', () => {
    const dbPath = path.join(dir, 'a.db');
    const db = new EventDatabase(dbPath);
    db.create({ subject: 'Staff Meeting', start_date: '2001-06-04', start_time: '10:00', location: 'Mine', source_file: 'old.csv' });

    const result = commitPst(db, dbPath, [file('one.pst'), file('two.pst', { optional: 'Lee' })], options);

    expect(result).toMatchObject({ imported: 0, merged: 2, skipped: 0 });
    expect(db.list()).toHaveLength(1);
    expect(db.list()[0]).toMatchObject({
      location: 'Mine', organizer: 'Pat', optional_attendees: 'Lee', end_time: '11:00', source_file: 'old.csv'
    });
    expect(fs.existsSync(result.backupPath!)).toBe(true);
    db.close();
  });

  it('records each file as the source and makes re-import a no-op', () => {
    const db = new EventDatabase(path.join(dir, 'b.db'));
    expect(commitPst(db, null, [file('one.pst')], options).imported).toBe(1);
    expect(commitPst(db, null, [file('one.pst')], options)).toMatchObject({ imported: 0, merged: 0, skipped: 1 });
    expect(db.list()[0].source_file).toBe('one.pst');
    db.close();
  });
});
