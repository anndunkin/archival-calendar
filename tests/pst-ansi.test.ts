import * as path from 'path';
import { PSTFile } from 'pst-extractor';
import { readPst } from '../src/main/pst-reader';

const file = path.join(__dirname, 'fixtures', 'ansi-format.pst');

describe('pre-2003 (ANSI) PST files', () => {
  it('opens and reads without error', async () => {
    const result = await readPst(file);
    expect(result.items).toHaveLength(0); // the fixture holds mail only
    expect(result.unreadableFolders).toEqual([]);
    const pst = new PSTFile(file);
    expect(pst.pstFileType).toBe(14);
    pst.close();
  });
});
