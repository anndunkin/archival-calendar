import React, { useEffect, useRef, useState } from 'react';
import { DeletedCandidate, DuplicateStrategy, PstResult, PstSummary } from '../../shared/types';
import { DeletedReview } from './DeletedReview';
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
  const [includeDeleted, setIncludeDeleted] = useState(true);
  const [candidates, setCandidates] = useState<DeletedCandidate[] | null>(null);
  const [restore, setRestore] = useState<Set<string>>(new Set());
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

  const choices = () => ({ strategy, timeZone, throughYear, calendars: [...selected] });

  const work = async (task: () => Promise<void>) => {
    setBusy(true);
    // Let the busy state paint before the main process starts working.
    await new Promise((resolve) => setTimeout(resolve, 50));
    try {
      await task();
    } catch (err) {
      setError(String(err));
    }
    setBusy(false);
  };

  const review = () =>
    work(async () => {
      const found = await window.archivalCalendar.reviewPst(summary!.token, choices());
      setRestore(new Set(found.filter((c) => !c.note).map((c) => c.id)));
      setCandidates(found);
    });

  const run = () =>
    work(async () => {
      setResult(
        await window.archivalCalendar.commitPst(summary!.token, {
          ...choices(),
          deleted: candidates ? [...restore] : []
        })
      );
    });

  const cancel = () => {
    void window.archivalCalendar.cancelPst();
    onClose();
  };

  if (error) {
    return (
      <Modal title="Outlook Import Failed" onClose={cancel} footer={<button onClick={cancel}>Close</button>}>
        <p>{error}</p>
      </Modal>
    );
  }

  if (result) {
    return (
      <Modal
        title="Outlook Import Complete"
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
      <Modal title="Reading Outlook File" onClose={cancel} footer={<button onClick={cancel}>Cancel</button>}>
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
          <p>Choose one or more PST or OST files.</p>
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
  if (candidates) {
    return (
      <Modal
        title="Review Deleted Entries"
        wide
        closeOnBackdrop={false}
        onClose={busy ? () => undefined : cancel}
        footer={
          <>
            <button onClick={() => setCandidates(null)} disabled={busy}>Back</button>
            <button onClick={cancel} disabled={busy}>Cancel</button>
            <button className="primary" onClick={run} disabled={busy || chosenCount + restore.size === 0}>
              {busy ? 'Importing…' : 'Import'}
            </button>
          </>
        }
      >
        <DeletedReview candidates={candidates} selected={restore} onChange={setRestore} disabled={busy} />
      </Modal>
    );
  }
  const reviewing = includeDeleted && summary.deleted > 0;

  const years = (c: { firstDate: string; lastDate: string }) => {
    const [from, to] = [c.firstDate.slice(0, 4), c.lastDate.slice(0, 4)];
    return from ? `, ${from === to ? from : `${from} to ${to}`}` : '';
  };

  return (
    <Modal
      title="Import from Outlook PST or OST"
      onClose={busy ? () => undefined : cancel}
      footer={
        <>
          <button onClick={cancel} disabled={busy}>Cancel</button>
          <button
            className="primary"
            onClick={reviewing ? review : run}
            disabled={busy || (chosenCount === 0 && !reviewing)}
          >
            {reviewing
              ? busy ? 'Comparing…' : 'Review deleted entries…'
              : busy ? 'Importing…' : 'Import'}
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
            {f.noCalendar && <span>. Listed in Ingested Files as: {f.noCalendar}.</span>}
            {f.previous && (
              <strong>
                {' '}
                {f.previous.status?.startsWith('no calendar') ? (
                  <>Checked before on {new Date(f.previous.imported_at).toLocaleDateString()}: {f.previous.status}.</>
                ) : (
                  <>
                    {f.previous.sameContent ? 'Already ingested' : 'A file with this name was ingested'} on{' '}
                    {new Date(f.previous.imported_at).toLocaleDateString()}
                    {f.previous.sameContent && f.previous.filename !== f.name ? ` as ${f.previous.filename}` : ''}.
                  </>
                )}
              </strong>
            )}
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
      {summary.deleted > 0 && (
        <label style={{ display: 'flex', marginBottom: 8 }}>
          <input
            type="checkbox"
            style={{ width: 'auto', marginRight: 8 }}
            checked={includeDeleted}
            disabled={busy}
            onChange={(e) => setIncludeDeleted(e.target.checked)}
          />
          Also check Deleted Items ({summary.deleted} items) and let me review what is missing
        </label>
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
