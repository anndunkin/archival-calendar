import React, { useEffect, useRef, useState } from 'react';
import { DuplicateStrategy, PstResult, PstSummary } from '../../shared/types';
import { PstProgress } from '../../shared/ipc';
import { Modal } from './Modal';

const STRATEGIES: [DuplicateStrategy, string][] = [
  ['merge', 'Merge missing details (keep one entry, fill its blank fields)'],
  ['skip', 'Skip duplicates'],
  ['create', 'Import anyway (keep both)']
];

export function PstImportDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [summary, setSummary] = useState<PstSummary | null>(null);
  const [result, setResult] = useState<PstResult | null>(null);
  const [progress, setProgress] = useState<PstProgress | null>(null);
  const [strategy, setStrategy] = useState<DuplicateStrategy>('merge');
  const [timeZone, setTimeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [throughYear, setThroughYear] = useState(2019);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const started = useRef(false);

  const zones = (Intl as unknown as { supportedValuesOf(key: string): string[] })
    .supportedValuesOf('timeZone');

  useEffect(() => window.archivalCalendar.onPstProgress(setProgress), []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    window.archivalCalendar.pickPst().then(
      (picked) => {
        if (!picked) return onClose();
        setSummary(picked);
        setSelected(new Set(picked.calendars.filter((c) => c.own).map((c) => c.key)));
        if (picked.lastDate) {
          setThroughYear(Math.min(Number(picked.lastDate.slice(0, 4)), new Date().getFullYear()));
        }
      },
      (err) => setError(String(err))
    );
  }, [onClose]);

  const run = async () => {
    if (!summary) return;
    setBusy(true);
    // Let the busy state paint before the main process starts writing.
    await new Promise((resolve) => setTimeout(resolve, 50));
    try {
      setResult(
        await window.archivalCalendar.commitPst(summary.token, {
          strategy, timeZone, throughYear, calendars: [...selected]
        })
      );
    } catch (err) {
      setError(String(err));
    }
    setBusy(false);
  };

  const cancel = () => {
    void window.archivalCalendar.cancelPst();
    onClose();
  };

  if (error) {
    return (
      <Modal title="PST Import Failed" onClose={cancel} footer={<button onClick={cancel}>Close</button>}>
        <p>{error}</p>
      </Modal>
    );
  }

  if (result) {
    return (
      <Modal
        title="PST Import Complete"
        onClose={onClose}
        footer={<button className="primary" onClick={onClose}>Done</button>}
      >
        <p>
          <strong>{result.imported}</strong> added, <strong>{result.merged}</strong> merged,{' '}
          <strong>{result.skipped}</strong> skipped, <strong>{result.failed}</strong> could not be read.
        </p>
        {result.firstDate && <p>Dates covered: {result.firstDate} to {result.lastDate}.</p>}
        {result.backupPath && <p className="muted">Backup made first: {result.backupPath}</p>}
      </Modal>
    );
  }

  if (!summary) {
    return (
      <Modal title="Reading PST" onClose={cancel} footer={<button onClick={cancel}>Cancel</button>}>
        {progress ? (
          <>
            <p>
              {progress.file} ({progress.index} of {progress.total}): {progress.found} calendar items
              found
            </p>
            <p className="muted">
              {progress.checked} entries checked
              {progress.folder ? ` · folder: ${progress.folder}` : ''}
            </p>
            {progress.skipped > 0 && (
              <p className="muted">{progress.skipped} unresponsive item(s) skipped.</p>
            )}
          </>
        ) : (
          <p>Choose one or more PST files.</p>
        )}
      </Modal>
    );
  }

  const chosen = summary.calendars.filter((c) => selected.has(c.key));
  const chosenCount = chosen.reduce((n, c) => n + c.count, 0);
  const toggle = (key: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const years = (c: { firstDate: string; lastDate: string }) => {
    const [from, to] = [c.firstDate.slice(0, 4), c.lastDate.slice(0, 4)];
    return from ? `, ${from === to ? from : `${from} to ${to}`}` : '';
  };

  return (
    <Modal
      title="Import from Outlook PST"
      onClose={busy ? () => undefined : cancel}
      footer={
        <>
          <button onClick={cancel} disabled={busy}>Cancel</button>
          <button className="primary" onClick={run} disabled={busy || chosenCount === 0}>
            {busy ? 'Importing…' : 'Import'}
          </button>
        </>
      }
    >
      <ul>
        {summary.files.map((f, i) => (
          <li key={i}>
            {f.name}:{' '}
            {f.error
              ? `could not be opened (${f.error})`
              : `${f.appointments} calendar items, ${f.series} of them repeating`}
          </li>
        ))}
      </ul>
      {summary.calendars.length > 0 && (
        <fieldset disabled={busy} style={{ border: 'none', padding: 0, margin: '0 0 12px' }}>
          <legend>Calendars to import ({chosenCount} entries selected; repeating meetings count once)</legend>
          <p style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => setSelected(new Set(summary.calendars.map((c) => c.key)))}>
              Select all
            </button>
            <button type="button" onClick={() => setSelected(new Set())}>Select none</button>
          </p>
          <div className="radio-group">
            {summary.calendars.map((c) => (
              <label key={c.key}>
                <input
                  type="checkbox"
                  style={{ width: 'auto', marginRight: 8 }}
                  checked={selected.has(c.key)}
                  onChange={() => toggle(c.key)}
                />
                {c.name}: {c.count} entries{years(c)}
                {summary.files.length > 1 ? ` (${c.file})` : ''}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {summary.skippedDeleted > 0 && (
        <p className="muted">{summary.skippedDeleted} items in Deleted Items are left out.</p>
      )}
      {summary.unreadable > 0 && <p className="muted">{summary.unreadable} items could not be read.</p>}
      {summary.unreadableFolders.length > 0 && (
        <p style={{ color: 'var(--danger)' }}>
          Folders that could not be opened: {summary.unreadableFolders.join(', ')}
        </p>
      )}
      <label className="form-field">
        Show times in time zone
        <select value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
          {(zones.includes(timeZone) ? zones : [timeZone, ...zones]).map((z) => (
            <option key={z} value={z}>{z}</option>
          ))}
        </select>
      </label>
      {chosen.some((c) => c.series > 0) && (
        <label className="form-field">
          Repeat meetings with no end date through the year
          <input
            type="number"
            min={1990}
            max={new Date().getFullYear()}
            value={throughYear}
            onChange={(e) => setThroughYear(Number(e.target.value))}
          />
        </label>
      )}
      <p className="muted">When an entry has the same subject, date and time as one already there:</p>
      <div className="radio-group">
        {STRATEGIES.map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name="pst-strategy"
              style={{ width: 'auto', marginRight: 8 }}
              checked={strategy === value}
              onChange={() => setStrategy(value)}
            />
            {label}
          </label>
        ))}
      </div>
    </Modal>
  );
}
