import React, { useEffect, useState } from 'react';
import { FileCheck, ImportLogEntry } from '../../shared/types';
import { Modal } from './Modal';

export function fmtSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '?';
  const units = ['bytes', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${unit ? value.toFixed(1) : value} ${units[unit]}`;
}

const when = (iso: string) => new Date(iso).toLocaleString();
const num = (n: number | null | undefined) => (n === null || n === undefined ? '?' : n.toLocaleString());

// A to Z, ignoring case, with 2 before 10.
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

export function IngestLogDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [log, setLog] = useState<ImportLogEntry[] | null>(null);
  const [checks, setChecks] = useState<FileCheck[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    window.archivalCalendar.importLog().then(
      // The same name more than once: newest first.
      (rows) => setLog([...rows].sort((a, b) => byName(a.filename, b.filename) || b.imported_at.localeCompare(a.imported_at))),
      (err) => setError(String(err))
    );
  }, []);

  const check = async () => {
    setBusy(true);
    try {
      const found = (await window.archivalCalendar.checkIngested()) ?? [];
      setChecks([...found].sort((a, b) => byName(a.name, b.name)));
    } catch (err) {
      setError(String(err));
    }
    setBusy(false);
  };

  return (
    <Modal
      title="Ingested Files"
      wide
      closeOnBackdrop={false}
      onClose={onClose}
      footer={
        <>
          <button onClick={check} disabled={busy}>{busy ? 'Checking…' : 'Check files…'}</button>
          <button className="primary" onClick={onClose}>Close</button>
        </>
      }
    >
      {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
      {checks.length > 0 && (
        <div className="table-scroll">
          <table className="log-table">
            <thead><tr><th>File</th><th>Size</th><th>Already ingested?</th></tr></thead>
            <tbody>
              {checks.map((c, i) => (
                <tr key={i}>
                  <td>{c.name}</td>
                  <td>{fmtSize(c.size)}</td>
                  <td>
                    {c.error
                      ? `Error: ${c.error}`
                      : !c.previous
                        ? 'No, new'
                        : c.previous.status?.startsWith('no calendar')
                          ? `Checked ${when(c.previous.imported_at)} as ${c.previous.filename}: ${c.previous.status}`
                          : `${c.previous.sameContent ? 'YES' : 'Probably (same name)'}, as ${c.previous.filename}, ${when(c.previous.imported_at)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="table-scroll">
        <table className="log-table">
          <thead>
            <tr>
              {['File', 'Status', 'Date', 'Entries', 'New', 'Duplicates', 'From Deleted Items', 'Size'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {log?.length === 0 && <tr><td colSpan={8}>Nothing ingested yet.</td></tr>}
            {log?.map((e) => (
              <tr key={e.id}>
                <td title={[e.path, e.sha256 && `SHA-256 ${e.sha256}`].filter(Boolean).join('\n')}>{e.filename}</td>
                <td>{e.status ?? 'complete'}</td>
                <td>{when(e.imported_at)}</td>
                <td>{num(e.total)}</td>
                <td>{num(e.records_imported)}</td>
                <td>{num(e.duplicates)}</td>
                <td>{e.format === 'pst' ? num(e.from_deleted) : ''}</td>
                <td>{fmtSize(e.size)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        Each calendar database keeps its own log. Files imported before version 1.5.0 show "?" where
        details were not recorded.
      </p>
    </Modal>
  );
}
