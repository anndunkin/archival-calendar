import { parseSeries, expandSeries } from '../src/shared/import/pst-recurrence';
import { buildPstEvents, PstItem } from '../src/shared/import/pst-events';

const BASE = 194074560;
const day = (iso: string) => Date.parse(iso + 'T00:00:00Z') / 60000;

interface Spec {
  frequency?: number;
  patternType: number;
  period: number;
  specific?: number[];
  endType?: number;
  count?: number;
  deleted?: string[];
  start: string;
  end?: string;
  startOffset?: number;
  exceptions?: { at: string; original: string; subject?: string }[];
}

/** Build an AppointmentRecurrencePattern blob as laid out in MS-OXOCAL. */
function blob(s: Spec): Buffer {
  const parts: Buffer[] = [];
  const u16 = (v: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(v); parts.push(b); };
  const u32 = (v: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); parts.push(b); };
  const time = (m: number) => u32(m + BASE);
  const at = (v: string) => Date.parse(v + 'Z') / 60000;
  const startOffset = s.startOffset ?? 600;
  u16(0x3004); u16(0x3004); u16(s.frequency ?? 0x200b); u16(s.patternType); u16(0);
  u32(0); u32(s.period); u32(0);
  (s.specific ?? []).forEach(u32);
  u32(s.endType ?? 0x2022); u32(s.count ?? 10); u32(0);
  u32((s.deleted ?? []).length); (s.deleted ?? []).forEach((d) => time(day(d)));
  u32(0);
  time(day(s.start)); time(day(s.end ?? '4500-12-31'));
  u32(0x3006); u32(0x3008); u32(startOffset); u32(startOffset + 60);
  u16((s.exceptions ?? []).length);
  for (const e of s.exceptions ?? []) {
    time(at(e.at)); time(at(e.at) + 60); time(at(e.original));
    u16(e.subject ? 1 : 0);
    if (e.subject) { u16(e.subject.length + 1); u16(e.subject.length); parts.push(Buffer.from(e.subject)); }
  }
  u32(0);
  return Buffer.concat(parts);
}

const dates = (b: Buffer, horizon = day('2030-01-01')) =>
  expandSeries(parseSeries(b), horizon).map((o) => new Date(o.start * 60000).toISOString().slice(0, 16));

describe('recurrence expansion', () => {
  it('weekly on two days, with a deleted and a moved occurrence', () => {
    const b = blob({
      patternType: 1, period: 1, specific: [0b0001010], count: 4, start: '1998-03-02',
      deleted: ['1998-03-04', '1998-03-09'],
      exceptions: [{ at: '1998-03-10T15:00', original: '1998-03-09T10:00', subject: 'Moved' }]
    });
    expect(dates(b)).toEqual(['1998-03-02T10:00', '1998-03-10T15:00', '1998-03-11T10:00']);
    expect(expandSeries(parseSeries(b), 0).find((o) => o.exception)?.exception?.subject).toBe('Moved');
  });

  it('daily, ending on a date', () => {
    const b = blob({ patternType: 0, period: 2880, endType: 0x2021, start: '1999-01-01', end: '1999-01-05' });
    expect(dates(b)).toEqual(['1999-01-01T10:00', '1999-01-03T10:00', '1999-01-05T10:00']);
  });

  it('monthly on the 31st clamps to short months', () => {
    const b = blob({ frequency: 0x200c, patternType: 2, period: 1, specific: [31], count: 3, start: '2001-01-31' });
    expect(dates(b)).toEqual(['2001-01-31T10:00', '2001-02-28T10:00', '2001-03-31T10:00']);
  });

  it('last Friday of the month', () => {
    const b = blob({ frequency: 0x200c, patternType: 3, period: 1, specific: [0b0100000, 5], count: 2, start: '2010-01-01' });
    expect(dates(b)).toEqual(['2010-01-29T10:00', '2010-02-26T10:00']);
  });

  it('open-ended yearly series stops at the horizon', () => {
    const b = blob({ frequency: 0x200d, patternType: 2, period: 12, specific: [4], endType: 0x2023, start: '2017-07-04' });
    expect(dates(b, day('2020-01-01'))).toHaveLength(3);
  });

  it('rejects truncated data', () => {
    expect(() => parseSeries(Buffer.alloc(20))).toThrow();
  });
});

const item = (over: Partial<PstItem>): PstItem => ({
  subject: 'S', start: null, end: null, allDay: false, location: '', description: '', category: '',
  organizer: '', required: '', optional: '', recurrence: null, timeZone: null, sourceFile: 'a.pst', calendar: 'root/0', ...over
});
const options = { timeZone: 'America/New_York', throughYear: 2019 };

/** TZSTRUCT for US Pacific time. */
function pacific(): Buffer {
  const b = Buffer.alloc(48);
  b.writeInt32LE(480, 0); b.writeInt32LE(0, 4); b.writeInt32LE(-60, 8);
  [[14, 11, 1], [32, 3, 2]].forEach(([at, month, week]) => {
    b.writeUInt16LE(month, at + 2); b.writeUInt16LE(week, at + 6); b.writeUInt16LE(2, at + 8);
  });
  return b;
}

describe('buildPstEvents', () => {
  it('shows timed entries in the chosen zone, honouring daylight saving', () => {
    const { events } = buildPstEvents(
      [item({ start: new Date('1997-07-01T17:00:00Z'), end: new Date('1997-07-01T18:00:00Z') })],
      options
    );
    expect(events[0]).toMatchObject({ start_date: '1997-07-01', start_time: '13:00', end_time: '14:00' });
  });

  it('keeps all-day entries on their date with no time', () => {
    const { events } = buildPstEvents(
      [item({ allDay: true, start: new Date('2005-05-01T07:00:00Z'), end: new Date('2005-05-02T07:00:00Z') })],
      options
    );
    expect(events[0]).toMatchObject({ start_date: '2005-05-01', end_date: '2005-05-02', start_time: '', all_day: 1 });
  });

  it('converts a Pacific series to Eastern', () => {
    const recurrence = blob({ patternType: 1, period: 1, specific: [0b0000010], count: 2, start: '2012-01-02' });
    const { events } = buildPstEvents([item({ recurrence, timeZone: pacific() })], options);
    expect(events.map((e) => `${e.start_date} ${e.start_time}`)).toEqual(['2012-01-02 13:00', '2012-01-09 13:00']);
  });

  it('keeps the first occurrence when the pattern is unreadable', () => {
    const { events, failed } = buildPstEvents(
      [item({ recurrence: Buffer.alloc(8), start: new Date('2000-01-03T15:00:00Z') })],
      options
    );
    expect(events).toHaveLength(1);
    expect(failed).toBe(1);
  });
});
