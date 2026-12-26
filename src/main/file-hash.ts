import * as fs from 'fs';
import { createHash } from 'crypto';

/** SHA-256 of a file, streamed so very large files do not freeze the app. */
export async function hashFile(
  filePath: string,
  signal?: AbortSignal,
  onBytes?: (done: number) => void
): Promise<string> {
  const hash = createHash('sha256');
  let done = 0;
  for await (const chunk of fs.createReadStream(filePath, { highWaterMark: 4 << 20, signal })) {
    hash.update(chunk as Buffer);
    done += (chunk as Buffer).length;
    onBytes?.(done);
  }
  return hash.digest('hex');
}
