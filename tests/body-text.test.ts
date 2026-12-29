import { htmlToText, rtfToText } from '../src/shared/import/body-text';

describe('htmlToText', () => {
  it('keeps the words and line breaks, dropping styles, comments and tags', () => {
    const html = '<html><head><style>p{color:red}</style></head><body><!-- x --><p>Agenda&nbsp;&amp; notes</p>' +
      '<div>Room&#32;4 &#x2013; <b>bring</b>\r\nslides</div><script>alert(1)</script></body></html>';
    expect(htmlToText(html)).toBe('Agenda & notes\n\nRoom 4 – bring slides');
  });

  it('returns nothing for an empty skeleton', () => {
    expect(htmlToText('<html><body><p>&nbsp;</p></body></html>')).toBe('');
  });

  it('copes with hostile or broken markup quickly', () => {
    const started = Date.now();
    htmlToText('<'.repeat(200000) + '<style>'.repeat(20000) + '<!--'.repeat(20000));
    expect(Date.now() - started).toBeLessThan(2000);
    expect(htmlToText('<head><p>still here</p>')).toBe('still here');
  });
});

describe('rtfToText', () => {
  it('reads paragraphs, escapes and Unicode, skipping font tables', () => {
    const rtf = "{\\rtf1\\ansi{\\fonttbl{\\f0 Calibri;}}{\\*\\generator X;}\\uc1 Caf\\'e9 \\u8211?menu\\par\\{ok\\}}";
    expect(rtfToText(rtf)).toBe('Café –menu\n{ok}');
  });

  it('reads text from HTML wrapped in RTF', () => {
    const rtf = '{\\rtf1\\ansi\\fromhtml1 {\\*\\htmltag64 <p>}Dial in first{\\*\\htmltag72 </p>}\\htmlrtf \\par\\htmlrtf0 }';
    expect(rtfToText(rtf)).toBe('Dial in first');
  });

  it('ignores anything that is not RTF', () => {
    expect(rtfToText('')).toBe('');
    expect(rtfToText('plain')).toBe('');
  });
});
