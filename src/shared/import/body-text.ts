/** Plain text from the HTML or RTF notes Outlook stores when there is no plain-text copy. */

const MAX_SOURCE = 5_000_000;
const MAX_TEXT = 100_000;

const tidy = (text: string): string =>
  text
    .replace(/\r/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_TEXT);

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', hellip: '…', copy: '©'
};

const decodeEntities = (s: string): string =>
  s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (all, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? all;
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });

const HIDDEN = new Set(['style', 'script', 'head', 'title']);
const BLOCKS = new Set(['br', 'p', 'div', 'tr', 'li', 'table', 'ul', 'ol', 'hr', 'blockquote',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

/** A single forward scan, so hostile markup cannot make it slow. */
export function htmlToText(html: string): string {
  const src = (html ?? '').slice(0, MAX_SOURCE).replace(/\0/g, '');
  const lower = src.replace(/[A-Z]/g, (c) => c.toLowerCase());
  let out = '';
  let at = 0;
  const unclosed = new Set<string>(); // search for each missing end tag only once
  while (at < src.length) {
    const open = src.indexOf('<', at);
    const chunk = src.slice(at, open < 0 ? src.length : open);
    out += decodeEntities(chunk.replace(/\s+/g, ' '));
    if (open < 0) break;
    if (src.startsWith('<!--', open)) {
      const end = src.indexOf('-->', open + 4);
      at = end < 0 ? src.length : end + 3;
      continue;
    }
    const close = src.indexOf('>', open + 1);
    if (close < 0) break;
    const tag = /^<(\/?)([a-z][a-z0-9]*)/.exec(lower.slice(open, open + 20));
    at = close + 1;
    if (!tag) continue;
    const [, slash, name] = tag;
    if (!slash && HIDDEN.has(name) && !unclosed.has(name)) {
      const end = lower.indexOf(`</${name}`, at);
      // An unclosed <head> must not swallow the whole message.
      if (end >= 0) at = end;
      else unclosed.add(name);
    } else if (BLOCKS.has(name)) out += '\n';
    else if (name === 'td' || name === 'th') out += ' ';
  }
  return tidy(out);
}

const SKIP = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header',
  'footer', 'listtable', 'listoverridetable', 'themedata', 'datastore', 'xmlnstbl']);
const WORDS: Record<string, string> = {
  par: '\n', line: '\n', row: '\n', sect: '\n', page: '\n', tab: ' ', cell: ' ',
  emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”'
};

export function rtfToText(rtf: string): string {
  const src = (rtf ?? '').slice(0, MAX_SOURCE);
  if (!src.startsWith('{\\rtf')) return '';
  const win1252 = new TextDecoder('windows-1252');
  const stack: { skip: boolean; uc: number }[] = [];
  let state = { skip: false, uc: 1 };
  let fallback = 0; // characters standing in for the last \uN
  let out = '';
  const emit = (s: string) => {
    if (fallback > 0) fallback--;
    else if (!state.skip) out += s;
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '{') {
      stack.push({ ...state });
      fallback = 0;
    } else if (c === '}') {
      state = stack.pop() ?? state;
      fallback = 0;
    } else if (c === '\\') {
      const next = src[i + 1] ?? '';
      if (next === '*') {
        state.skip = true;
        i++;
      } else if (next === "'") {
        const byte = parseInt(src.slice(i + 2, i + 4), 16);
        if (!Number.isNaN(byte)) emit(win1252.decode(new Uint8Array([byte])));
        i += 3;
      } else if (/[a-z]/i.test(next)) {
        const m = /^([a-z]{1,32})(-?\d{1,10})? ?/i.exec(src.slice(i + 1, i + 46))!;
        const [all, word, num] = m;
        i += all.length;
        if (SKIP.has(word)) state.skip = true;
        else if (word === 'uc') state.uc = Number(num ?? 1);
        else if (word === 'u' && num) {
          if (!state.skip) out += String.fromCharCode(Number(num) & 0xffff);
          fallback = state.uc;
        } else if (word in WORDS) emit(WORDS[word]);
      } else {
        // \\ \{ \} are literal; \~ is a space; a backslash-newline ends a paragraph.
        if ('\\{}'.includes(next)) emit(next);
        else if (next === '~') emit(' ');
        else if (next === '\n' || next === '\r') emit('\n');
        i++;
      }
    } else if (c !== '\r' && c !== '\n') emit(c);
  }
  return tidy(out);
}
