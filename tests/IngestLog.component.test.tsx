import React from 'react';
import { render, screen } from '@testing-library/react';
import { IngestLogDialog } from '../src/renderer/components/IngestLogDialog';

it('lists ingested files alphabetically, newest first for a repeated name', async () => {
  const row = (id: number, filename: string, day: string) => ({
    id, filename, format: 'pst', records_imported: 0, imported_at: `2026-12-${day}T12:00:00Z`, status: `row ${id}`
  });
  (window as any).archivalCalendar = {
    importLog: async () => [row(1, 'file10.pst', '26'), row(2, 'Zeta.pst', '25'), row(3, 'archive.pst', '24'), row(4, 'file2.pst', '23'), row(5, 'archive.pst', '26')]
  };
  render(<IngestLogDialog onClose={() => undefined} />);
  await screen.findByText('Zeta.pst');
  const rows = screen.getAllByRole('row').slice(1).map((r) => r.textContent!.match(/row \d/)![0]);
  expect(rows).toEqual(['row 5', 'row 3', 'row 4', 'row 1', 'row 2']);
});
