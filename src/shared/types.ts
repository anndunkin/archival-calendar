export interface CalendarEvent {
  id?: number;
  subject: string;
  start_date: string; // ISO date: YYYY-MM-DD
  start_time: string; // HH:MM (24h) or ''
  end_date: string; // YYYY-MM-DD or ''
  end_time: string; // HH:MM or ''
  all_day: number; // 0 | 1
  description: string;
  location: string;
  category: string;
  organizer: string; // meeting organizer (raw string)
  required_attendees: string; // required attendees, raw list as it appears in source
  optional_attendees: string; // optional attendees, raw list as it appears in source
  rrule: string; // raw RRULE from ICS (e.g. FREQ=YEARLY) or ''
  source_file: string; // filename this event was imported from
  created_at: string;
}

export type NewEvent = Partial<CalendarEvent>;

export interface ImportLogEntry {
  id?: number;
  filename: string;
  format: string;
  records_imported: number;
  imported_at: string;
  // Recorded since 1.5.0; older rows have null.
  path?: string | null;
  size?: number | null;
  sha256?: string | null;
  total?: number | null;
  duplicates?: number | null;
  from_deleted?: number | null;
  status?: string | null;
}

export type FileFacts = Pick<ImportLogEntry, 'path' | 'size' | 'sha256'>;

/** An earlier ingest of the same file. */
export interface PreviousIngest {
  filename: string;
  imported_at: string;
  status?: string | null;
  sameContent: boolean; // false: only the name matches a record made before 1.5.0
}

export interface FileCheck {
  name: string;
  size: number;
  previous: PreviousIngest | null;
  error?: string;
}

/** An entry found only in Deleted Items, offered for review. */
export interface DeletedCandidate {
  id: string;
  file: string;
  subject: string;
  location: string;
  organizer: string;
  attendees: string;
  firstDate: string;
  lastDate: string;
  time: string; // '' for all-day
  count: number; // dates that would be added
  note: '' | 'cancelled' | 'moved' | 'series';
}

export type ImportFormat = 'csv' | 'ics' | 'pst';

export type DuplicateStrategy = 'merge' | 'skip' | 'create';

export interface ImportSummary {
  imported: number;
  skipped: number;
  merged: number; // existing entries that gained details
  failed: number;
  total: number;
  errors: string[];
}

export interface PstCalendar {
  key: string; // identifies the calendar when committing
  file: string;
  name: string;
  count: number;
  series: number;
  firstDate: string;
  lastDate: string;
  own: boolean; // the file's main calendar, ticked by default
}

export interface PstSummary {
  calendars: PstCalendar[];
  token: number;
  files: {
    name: string;
    appointments: number;
    series: number;
    error?: string;
    noCalendar?: string; // why it was logged as having none
    previous?: PreviousIngest | null;
  }[];
  appointments: number;
  series: number;
  deleted: number; // calendar items found in Deleted Items
  unreadable: number;
  unreadableFolders: string[];
  firstDate: string;
  lastDate: string;
}

export interface PstCommitOptions {
  strategy: DuplicateStrategy;
  timeZone: string;
  throughYear: number;
  calendars: string[]; // keys of the calendars to import
  deleted?: string[]; // ids of the reviewed Deleted Items entries to import
}

export interface PstResult extends ImportSummary {
  firstDate: string;
  lastDate: string;
  backupPath: string | null;
}

export interface ParsedImport {
  events: NewEvent[];
  /** For CSV: the raw header row so the renderer can offer a field-mapping dialog. */
  headers?: string[];
  /** For CSV: raw rows of values aligned to headers, used after mapping. */
  rows?: string[][];
}

/** Maps a source column name to a CalendarEvent field key. */
export type FieldMapping = Record<string, keyof CalendarEvent | ''>;

export type RecurringCategory = 'Birthday' | 'Anniversary' | 'Other';

export interface RecurringItem {
  /** Stable key derived from normalized subject + month/day. */
  key: string;
  subject: string;
  month: number; // 1-12
  day: number; // 1-31
  years: number[]; // distinct years, ascending
  count: number; // number of source event instances
  category: RecurringCategory;
  /** 'rrule' = FREQ=YEARLY present in source; 'inferred' = detected by month/day repetition. */
  source: 'rrule' | 'inferred';
}

export interface AppSettings {
  databasePath: string | null;
  theme: 'light' | 'dark';
  /** When true, cluster similar (not just identical) subjects when detecting annual items. */
  fuzzyRecurring: boolean;
}

export const EVENT_FIELDS: (keyof CalendarEvent)[] = [
  'subject',
  'start_date',
  'start_time',
  'end_date',
  'end_time',
  'all_day',
  'description',
  'location',
  'category',
  'organizer',
  'required_attendees',
  'optional_attendees',
  'rrule',
  'source_file'
];

/** Fields offered as targets in the CSV column-mapping dialog, with labels. */
export const MAPPABLE_FIELDS: { key: keyof CalendarEvent; label: string }[] = [
  { key: 'subject', label: 'Subject / Title' },
  { key: 'start_date', label: 'Start Date' },
  { key: 'start_time', label: 'Start Time' },
  { key: 'end_date', label: 'End Date' },
  { key: 'end_time', label: 'End Time' },
  { key: 'all_day', label: 'All Day Event' },
  { key: 'location', label: 'Location' },
  { key: 'description', label: 'Description' },
  { key: 'category', label: 'Category' },
  { key: 'organizer', label: 'Meeting Organizer' },
  { key: 'required_attendees', label: 'Required Attendees' },
  { key: 'optional_attendees', label: 'Optional Attendees' }
];

export function emptyEvent(): CalendarEvent {
  return {
    subject: '',
    start_date: '',
    start_time: '',
    end_date: '',
    end_time: '',
    all_day: 0,
    description: '',
    location: '',
    category: '',
    organizer: '',
    required_attendees: '',
    optional_attendees: '',
    rrule: '',
    source_file: '',
    created_at: new Date().toISOString()
  };
}
