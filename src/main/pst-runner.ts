/** Runs the PST worker, skipping any step that stops responding. */
import { Worker } from 'worker_threads';
import type { PstReadResult, PstStep } from './pst-reader';

export const STALL_MS = 60_000;
const MAX_STALLS = 20;

export class PstCancelled extends Error {
  constructor() {
    super('Cancelled');
  }
}

export interface RunOptions {
  workerPath: string | URL;
  filePath: string;
  signal: AbortSignal;
  onStep?: (step: PstStep, stalls: number) => void;
  onStall?: (step: PstStep) => void;
  stallMs?: number;
}

type Outcome = { result: PstReadResult } | { stalledAt: PstStep | null };

function attempt(options: RunOptions, skip: string[]): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    if (options.signal.aborted) return reject(new PstCancelled());
    const worker = new Worker(options.workerPath, {
      workerData: { filePath: options.filePath, skip },
      // The library logs every unreadable folder; do not pipe that anywhere.
      stdout: true,
      stderr: true
    });
    worker.stdout.resume();
    worker.stderr.resume();
    let last: PstStep | null = null;
    let timer: NodeJS.Timeout;
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      options.signal.removeEventListener('abort', abort);
      worker.removeAllListeners();
      worker.on('error', () => undefined);
      void worker.terminate();
      settle();
    };
    const abort = () => finish(() => reject(new PstCancelled()));
    const watch = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => finish(() => resolve({ stalledAt: last })),
        options.stallMs ?? STALL_MS
      );
    };
    options.signal.addEventListener('abort', abort);
    worker.on('message', (m) => {
      if (m.type === 'step') {
        last = m.step;
        watch();
        options.onStep?.(m.step, skip.length);
      } else if (m.type === 'done') {
        finish(() => resolve({ result: revive(m.result) }));
      } else {
        finish(() => reject(new Error(m.message)));
      }
    });
    worker.on('error', (err) => finish(() => reject(err)));
    worker.on('exit', (code) => finish(() => reject(new Error(`PST reader stopped (code ${code})`))));
    watch();
  });
}

/** Buffers arrive from a worker as plain Uint8Arrays. */
function revive(result: PstReadResult): PstReadResult {
  const buffer = (b: Uint8Array | null) => (b ? Buffer.from(b) : null);
  for (const item of [...result.items, ...result.deletedItems]) {
    item.recurrence = buffer(item.recurrence);
    item.timeZone = buffer(item.timeZone);
  }
  return result;
}

export async function runPstRead(options: RunOptions): Promise<PstReadResult> {
  const skip: string[] = [];
  for (;;) {
    const outcome = await attempt(options, skip);
    if ('result' in outcome) return outcome.result;
    const step = outcome.stalledAt;
    // A file that cannot even be opened, or jams repeatedly, is given up on.
    if (!step || step.key === 'root#open' || skip.includes(step.key) || skip.length >= MAX_STALLS) {
      throw new Error('The file stopped responding and could not be read.');
    }
    skip.push(step.key);
    options.onStall?.(step);
  }
}
