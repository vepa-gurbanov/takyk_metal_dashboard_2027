/**
 * Excel (.xlsx) download without any library: a small uncompressed ZIP with the SpreadsheetML parts.
 * One sheet per block (main table + each section), bold header rows, numbers stay numbers.
 */
import type { Report } from './pdf';

type Sheet = { name: string; rows: (string | number | null)[][]; bold: Set<number>; widths: number[] };

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const enc = new TextEncoder();

function zip(files: { name: string; data: string }[]) {
  const parts: Uint8Array[] = []; const central: Uint8Array[] = []; let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const size = central.reduce((t, p) => t + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)] as BlobPart[], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const col = (i: number) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
/** "1 234,5" (ru-RU format) -> 1234.5 ; anything else stays text */
export const toNum = (v: string) => { const t = String(v ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(t) ? +t : null; };

function sheetXml(s: Sheet) {
  const rows = s.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    if (v === null || v === '') return '';
    const ref = col(ci) + (ri + 1), st = s.bold.has(ri) ? ' s="1"' : '';
    return typeof v === 'number' ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const cols = s.widths.length ? `<cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, Math.max(8, w + 2))}" customWidth="1"/>`).join('')}</cols>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${rows}</sheetData></worksheet>`;
}

function build(sheets: Sheet[]) {
  const names = new Set<string>();
  const nm = (n: string) => { let b = n.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28).trim() || 'Sahypa', x = b, i = 2; while (names.has(x.toLowerCase())) x = `${b.slice(0, 25)} ${i++}`; names.add(x.toLowerCase()); return x; };
  const sh = sheets.map(s => ({ ...s, name: nm(s.name) }));
  return zip([
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sh.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sh.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sh.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sh.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
    ...sh.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
  ]);
}

function table(head: string[], rows: string[][], num: number[] = []) {
  const out: (string | number | null)[][] = [head];
  for (const r of rows) out.push(r.map((c, i) => (num.includes(i) ? toNum(c) ?? c : c)));
  return out;
}
function widths(rows: (string | number | null)[][]) { const w: number[] = []; for (const r of rows) r.forEach((v, i) => { w[i] = Math.max(w[i] || 0, String(v ?? '').length); }); return w; }

/** The same data as a printed report, as an .xlsx file: the first sheet holds title, summary and the main table, each section gets its own sheet. */
export function downloadXlsx(r: Report, file?: string) {
  const sheets: Sheet[] = [];
  const first: (string | number | null)[][] = [[r.title]]; const bold = new Set<number>([0]);
  if (r.subtitle) first.push([r.subtitle]);
  for (const [k, v] of r.summary || []) first.push([k, toNum(v) ?? v]);
  if (r.head.length) { first.push([]); bold.add(first.length); first.push(...table(r.head, r.rows, r.numCols)); }
  sheets.push({ name: (r.sheetName || r.title), rows: first, bold, widths: widths(first.slice(first.length > 3 ? 2 : 0)) });
  const many = (r.sections || []).length > 12;   // very many sections: keep them on one sheet, one block under another
  if (many) {
    const rows: (string | number | null)[][] = []; const b = new Set<number>();
    for (const s of r.sections || []) { b.add(rows.length); rows.push([s.title]); b.add(rows.length); rows.push(...table(s.head, s.rows, s.numCols)); rows.push([]); }
    sheets.push({ name: 'Jikme-jik', rows, bold: b, widths: widths(rows.filter((_, i) => !b.has(i) || i === 1)) });
  } else for (const s of r.sections || []) { const rows = table(s.head, s.rows, s.numCols); sheets.push({ name: s.sheet || s.title, rows: [[s.title], ...rows], bold: new Set([0, 1]), widths: widths(rows) }); }
  const blob = build(sheets); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = (file || r.title).replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.xlsx';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
