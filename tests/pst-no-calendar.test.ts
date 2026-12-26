import { EventDatabase } from '../src/main/database';
import { noCalendarStatus, summarizePst } from '../src/main/pst-commit';

const read = (over = {}) => ({
  items: [], calendars: [], deletedItems: [], failed: 0, unreadableFolders: [] as string[], ...over
});

describe('files with no calendar', () => {
  it('are described, with a warning for anything unreadable', () => {
    expect(noCalendarStatus(read())).toBe('no calendar entries');
    expect(noCalendarStatus(read({ failed: 2, unreadableFolders: ['All Messages'] })))
      .toBe('no calendar entries (partly unreadable: All Messages, 2 entries)');
    expect(noCalendarStatus(read({ items: [{}] }))).toBeNull();
    expect(noCalendarStatus(read({ deletedItems: [{}] }))).toBeNull();
  });

  it('are not described when they could not be opened', () => {
    const summary = summarizePst(1, [{ name: 'bad.pst', error: 'broken', ...read() }]);
    expect(summary.files[0].noCalendar).toBeUndefined();
  });

  it('are recognised later, even after events are cleared', () => {
    const db = new EventDatabase(':memory:');
    db.logImport({
      filename: 'mail.pst', format: 'pst', records_imported: 0, sha256: 'abc',
      status: 'no calendar entries', imported_at: '2026-12-26T00:00:00Z'
    });
    db.clearAll();
    expect(db.findImport('copy.pst', 'abc')).toMatchObject({ status: 'no calendar entries', sameContent: true });
    db.close();
  });
});
