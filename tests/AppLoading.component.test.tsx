import React from 'react';
import { act, render } from '@testing-library/react';
import { App } from '../src/renderer/App';

it('loads the calendar once and does not keep polling', async () => {
  jest.useFakeTimers();
  const listEvents = jest.fn().mockResolvedValue([]);
  (window as unknown as { archivalCalendar: unknown }).archivalCalendar = {
    listEvents,
    dbInfo: jest.fn().mockResolvedValue({ path: '/a.db', filename: 'a.db', count: 0 }),
    listRecurring: jest.fn().mockResolvedValue([]),
    getSettings: jest.fn().mockResolvedValue({ databasePath: '/a.db', theme: 'light', fuzzyRecurring: false }),
    onMenuEvent: () => () => undefined,
    onSeedProgress: () => () => undefined
  };
  render(<App />);
  await act(async () => { await jest.advanceTimersByTimeAsync(60_000); });
  expect(listEvents).toHaveBeenCalledTimes(1);
  jest.useRealTimers();
});
