import React, { useState } from 'react';
import { DeletedCandidate } from '../../shared/types';

const NOTES = { '': '', cancelled: 'cancellation notice', moved: 'may have been rescheduled', series: 'repeating series' };

interface Props {
  candidates: DeletedCandidate[];
  selected: Set<string>;
  onChange: (selected: Set<string>) => void;
  disabled: boolean;
}

/** Checklist of entries found only in Deleted Items. */
export function DeletedReview({ candidates, selected, onChange, disabled }: Props): React.JSX.Element {
  const [filter, setFilter] = useState('');
  if (!candidates.length) {
    return <p>Every entry in Deleted Items is already in your calendar. There is nothing extra to add.</p>;
  }
  const wanted = filter.trim().toLowerCase();
  const shown = candidates.filter((c) =>
    `${c.subject} ${c.location} ${c.organizer} ${c.attendees} ${c.firstDate}`.toLowerCase().includes(wanted)
  );
  const setShown = (on: boolean) => {
    const next = new Set(selected);
    for (const c of shown) if (on) next.add(c.id); else next.delete(c.id);
    onChange(next);
  };
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    onChange(next);
  };

  return (
    <fieldset disabled={disabled} style={{ border: 'none', padding: 0, margin: 0 }}>
      <p>
        {candidates.length} item(s) in Deleted Items are not already in your calendar; {selected.size}{' '}
        ticked. Nothing is saved until you choose Import.
      </p>
      <p className="muted">Repeating series, cancellations and possibly rescheduled entries start unticked. Tick a series only if all of its dates belong.</p>
      <input
        aria-label="Filter deleted entries"
        placeholder="Filter by title, person, place or date"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <p style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => setShown(true)}>Tick all shown</button>
        <button type="button" onClick={() => setShown(false)}>Untick all shown</button>
      </p>
      <ul className="review-list">
        {shown.map((c) => (
          <li key={c.id}>
            <label>
              <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
              <span>
                <strong>{c.subject || '(no title)'}</strong>
                <br />
                {c.firstDate}
                {c.time && ` ${c.time}`}
                {c.count > 1 && ` to ${c.lastDate}, ${c.count} dates`}
                {NOTES[c.note] && ` · ${NOTES[c.note]}`}
                <span className="muted review-detail">
                  {[c.location, c.organizer, c.attendees, c.file].filter(Boolean).join(' · ')}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
