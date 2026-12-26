/** Reads one PST off the main thread, so the app stays responsive and can give up on it. */
import { parentPort, workerData } from 'worker_threads';
import { readPst } from './pst-reader';

const { filePath, skip } = workerData as { filePath: string; skip: string[] };

readPst(filePath, (step) => parentPort!.postMessage({ type: 'step', step }), new Set(skip)).then(
  (result) => parentPort!.postMessage({ type: 'done', result }),
  (err) =>
    parentPort!.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) })
);
