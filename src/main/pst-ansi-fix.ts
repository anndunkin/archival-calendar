/**
 * pst-extractor 1.12.0 walks the index B-tree of pre-2003 ("ANSI") PST files by
 * comparing Long objects with `>`, which compares them as text and follows the
 * wrong branch. This replaces that one lookup for ANSI files (MS-PST 2.2.2.7).
 */
import * as fs from 'fs';
import { PSTFile } from 'pst-extractor';

const PAGE = 512;
const ENTRIES = 496;

interface AnsiPst {
  pstFD: number;
  pstFileType: number;
  findBtreeItem(index: { toNumber(): number }, descTree: boolean): Buffer;
}

const proto = PSTFile.prototype as unknown as AnsiPst;
const original = proto.findBtreeItem;

proto.findBtreeItem = function (this: AnsiPst, index, descTree) {
  if (this.pstFileType !== 14) return original.call(this, index, descTree);
  const read = (offset: number, length: number) => {
    const buf = Buffer.alloc(length);
    if (fs.readSync(this.pstFD, buf, 0, length, offset) !== length) {
      throw new Error('PST file is truncated');
    }
    return buf;
  };
  const id = index.toNumber();
  const missing = () => new Error(`PST index entry ${id} not found`);
  // Root page positions from the header: node tree, then block tree.
  let offset = read(descTree ? 188 : 196, 4).readUInt32LE(0);

  for (let depth = 0; depth < 32; depth++) {
    const page = read(offset, PAGE);
    const count = page[ENTRIES];
    const size = page[ENTRIES + 2];
    const level = page[ENTRIES + 3];
    if (level > 0) {
      let child = -1;
      for (let i = 0; i < count && page.readUInt32LE(i * size) <= id; i++) {
        child = page.readUInt32LE(i * size + 8);
      }
      if (child < 0) throw missing();
      offset = child;
      continue;
    }
    for (let i = 0; i < count; i++) {
      if (page.readUInt32LE(i * size) === id) {
        return Buffer.from(page.subarray(i * size, i * size + (descTree ? 16 : 12)));
      }
    }
    throw missing();
  }
  throw missing();
};
