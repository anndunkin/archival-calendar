import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { DeletedReview } from '../src/renderer/components/DeletedReview';
import { DeletedCandidate } from '../src/shared/types';

const candidate = (id: string, subject: string): DeletedCandidate => ({
  id, subject, file: 'a.pst', location: '<img src=x onerror=alert(1)>', organizer: '', attendees: '',
  firstDate: '2010-05-01', lastDate: '2010-05-01', time: '18:00', count: 1, note: ''
});

function Harness() {
  const [selected, setSelected] = useState(new Set(['1', '2']));
  return (
    <DeletedReview candidates={[candidate('1', 'Dinner'), candidate('2', 'Visit')]}
      selected={selected} onChange={setSelected} disabled={false} />
  );
}

it('lists entries, filters and unticks, rendering file text inertly', () => {
  const { container } = render(<Harness />);
  expect(container.querySelector('img')).toBeNull();
  fireEvent.change(screen.getByLabelText('Filter deleted entries'), { target: { value: 'visit' } });
  expect(screen.queryByText('Dinner')).toBeNull();
  fireEvent.click(screen.getByText('Untick all shown'));
  expect(screen.getByText(/1 ticked/)).toBeTruthy();
});
