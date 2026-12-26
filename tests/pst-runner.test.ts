import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { runPstRead, PstCancelled } from '../src/main/pst-runner';

/** A stand-in worker that jams on one step unless told to skip it. */
const fake = path.join(os.tmpdir(), 'pst-fake-worker.js');
beforeAll(() =>
  fs.writeFileSync(
    fake,
    `const { parentPort, workerData } = require('worker_threads');
     const step = (key) => parentPort.postMessage({ type: 'step', step: { key, folder: 'Calendar', item: 1, checked: 0, found: 0 } });
     step('root#open');
     if (workerData.filePath === 'jam' && !workerData.skip.includes('a#1')) { step('a#1'); for (;;) {} }
     parentPort.postMessage({ type: 'done', result: {
       items: [{ recurrence: new Uint8Array([1, 2]), timeZone: null }],
       skippedDeleted: 0, failed: workerData.skip.length, unreadableFolders: [] } });`
  )
);

const run = (filePath: string, signal = new AbortController().signal) =>
  runPstRead({ workerPath: fake, filePath, signal, stallMs: 1000 });

describe('PST worker runner', () => {
  it('returns items with their binary fields as Buffers', async () => {
    const result = await run('ok');
    expect(Buffer.isBuffer(result.items[0].recurrence)).toBe(true);
    expect(result.failed).toBe(0);
  });

  it('skips a step that stops responding and finishes the file', async () => {
    const result = await run('jam');
    expect(result.failed).toBe(1);
  }, 15000);

  it('can be cancelled while jammed', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 300);
    await expect(run('jam', controller.signal)).rejects.toBeInstanceOf(PstCancelled);
  });
});
