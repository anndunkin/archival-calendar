/**
 * pst-extractor reads the file a few bytes at a time, one system call each.
 * This serves those small reads from recently used 64 KB blocks.
 */
import * as fs from 'fs';
import { PSTFile } from 'pst-extractor';

const BLOCK = 64 * 1024;
const MAX_BLOCKS = 512; // 32 MB

interface Reader {
  pstFD: number;
  readSync(buffer: Buffer, length: number, position: number): number;
}

const caches = new WeakMap<Reader, Map<number, Buffer>>();
const proto = PSTFile.prototype as unknown as Reader;
const original = proto.readSync;

proto.readSync = function (this: Reader, buffer, length, position) {
  if (!(this.pstFD > 0) || length >= BLOCK) return original.call(this, buffer, length, position);
  let cache = caches.get(this);
  if (!cache) caches.set(this, (cache = new Map()));
  let done = 0;
  while (done < length) {
    const at = position + done;
    const index = Math.floor(at / BLOCK);
    let block = cache.get(index);
    if (!block) {
      const fresh = Buffer.allocUnsafe(BLOCK);
      block = fresh.subarray(0, fs.readSync(this.pstFD, fresh, 0, BLOCK, index * BLOCK));
      if (cache.size >= MAX_BLOCKS) cache.delete(cache.keys().next().value as number);
      cache.set(index, block);
    }
    const copied = block.copy(buffer, done, at - index * BLOCK, at - index * BLOCK + length - done);
    if (copied === 0) break; // end of file
    done += copied;
  }
  return done;
};
