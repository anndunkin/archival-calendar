import { CalendarEvent, NewEvent } from '../types';

function norm(value: string | undefined | null): string {
  return (value ?? '').toString().trim().toLowerCase();
}

/** Duplicate key: same subject + same start date + same start time. */
export function dupKey(e: NewEvent): string {
  // All-day entries are exported with either no time or midnight.
  const time = e.all_day || e.start_time === '00:00' ? '' : norm(e.start_time);
  return `${norm(e.subject)}|${norm(e.start_date)}|${time}`;
}

export function buildDuplicateIndex(existing: CalendarEvent[]): Set<string> {
  const set = new Set<string>();
  for (const e of existing) set.add(dupKey(e));
  return set;
}

/** True when the candidate matches an existing event (subject + start date/time). */
export function isDuplicate(candidate: NewEvent, index: Set<string>): boolean {
  return index.has(dupKey(candidate));
}

const MERGEABLE = [
  'end_date', 'end_time', 'description', 'location', 'category', 'organizer',
  'required_attendees', 'optional_attendees', 'rrule'
] as const;

/** Fields the existing entry lacks and the incoming one has. Never overwrites. */
export function missingDetails(existing: NewEvent, incoming: NewEvent): NewEvent {
  const patch: NewEvent = {};
  for (const field of MERGEABLE) {
    if (!norm(existing[field]) && norm(incoming[field])) patch[field] = incoming[field];
  }
  return patch;
}
