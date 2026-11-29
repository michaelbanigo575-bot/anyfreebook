/** Makes a simple Word file in the browser. A .docx is a zip of XML files; these are stored uncompressed. */

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(b: Uint8Array) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function zip(files: [string, string][]): Uint8Array {
  const enc = new TextEncoder();
  const body: number[] = [], index: number[] = [];
  const u16 = (a: number[], v: number) => a.push(v & 255, (v >>> 8) & 255);
  const u32 = (a: number[], v: number) => { u16(a, v & 0xffff); u16(a, v >>> 16); };
  const add = (a: number[], b: Uint8Array) => { for (let i = 0; i < b.length; i++) a.push(b[i]); };
  for (const [name, content] of files) {
    const n = enc.encode(name), data = enc.encode(content), crc = crc32(data), at = body.length;
    u32(body, 0x04034b50); u16(body, 20); u16(body, 0x0800); u16(body, 0); u32(body, 0x00210000); u32(body, crc); u32(body, data.length); u32(body, data.length); u16(body, n.length); u16(body, 0); add(body, n); add(body, data);
    u32(index, 0x02014b50); u16(index, 20); u16(index, 20); u16(index, 0x0800); u16(index, 0); u32(index, 0x00210000); u32(index, crc); u32(index, data.length); u32(index, data.length); u16(index, n.length); u16(index, 0); u16(index, 0); u16(index, 0); u16(index, 0); u32(index, 0); u32(index, at); add(index, n);
  }
  const end: number[] = [];
  u32(end, 0x06054b50); u16(end, 0); u16(end, 0); u16(end, files.length); u16(end, files.length); u32(end, index.length); u32(end, body.length); u16(end, 0);
  return Uint8Array.from(body.concat(index, end));
}

// removes characters XML cannot hold, then escapes the rest
const xml = (s: string) => s.replace(/[^\t\n\r -퟿-�\uD800-\uDFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function runs(line: string, size: number, bold: boolean) {
  return line.split(/\*\*(.+?)\*\*/g).map((part, i) => (part
    ? `<w:r><w:rPr>${bold || i % 2 ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xml(part)}</w:t></w:r>` : '')).join('');
}

export function makeDocx(title: string, text: string): Uint8Array {
  const para = (line: string, size = 22, bold = false, indent = 0) =>
    `<w:p><w:pPr><w:spacing w:after="120"/>${indent ? `<w:ind w:left="${indent}" w:hanging="260"/>` : ''}</w:pPr>${runs(line, size, bold)}</w:p>`;
  const body = [para(title, 36, true), ...text.split('\n').filter(l => l.trim()).map(l => {
    const h = l.match(/^(#{1,3}) (.*)$/);
    if (h) return para(h[2], [30, 26, 24][h[1].length - 1], true);
    if (l.startsWith('- ')) return para(`•  ${l.slice(2)}`, 22, false, 620);
    return para(l, 22, false, /^\d+\. /.test(l) ? 620 : 0);
  })].join('');
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ['word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`],
  ]);
}
