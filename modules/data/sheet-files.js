// Read and write spreadsheet files in the browser, with no extra libraries.
//   .xlsx  An .xlsx file is a zip of XML files. Reading unzips it with the browser's own
//          DecompressionStream; writing builds an uncompressed zip that Excel, Google Sheets
//          and LibreOffice all open.
//   .csv   Comma, semicolon or tab separated, with quotes; written with a UTF-8 BOM so Excel
//          shows ₹ and non-English names correctly.
// readSheetFile(file) → Promise<string[][]> (rows of cell text, first sheet only)
// downloadSheet(filename, rows, 'xlsx' | 'csv')

// ---------- CSV ----------
function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] || '',
    count = (ch) => first.split(ch).length - 1,
    sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [],
    cell = '',
    q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') (cell += '"'), i++;
        else q = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === sep) row.push(cell), (cell = '');
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell), rows.push(row), (row = []), (cell = '');
    } else cell += ch;
  }
  if (cell !== '' || row.length) row.push(cell), rows.push(row);
  return rows;
}
function toCsv(rows) {
  const esc = (v) => {
    let s = v == null ? '' : String(v);
    // stop spreadsheet apps treating text as a formula
    if (/^[=+\-@]/.test(s) && !/^[+-]?\d[\d\s.,]*$/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}

// ---------- zip ----------
async function unzipFiles(buf) {
  const dv = new DataView(buf),
    u8 = new Uint8Array(buf),
    out = {};
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error('not-zip');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('bad-zip');
    const method = dv.getUint16(p + 10, true),
      csize = dv.getUint32(p + 20, true),
      nlen = dv.getUint16(p + 28, true),
      xlen = dv.getUint16(p + 30, true),
      clen = dv.getUint16(p + 32, true),
      off = dv.getUint32(p + 42, true),
      name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true),
      data = u8.subarray(start, start + csize);
    out[name] = { method, data };
  }
  return {
    async text(name) {
      const f = out[name];
      if (!f) return null;
      if (f.method === 0) return dec.decode(f.data);
      if (f.method !== 8) throw new Error('zip-method');
      const s = new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(s).text();
    },
    has: (name) => !!out[name],
  };
}
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipFiles(files) {
  const enc = new TextEncoder(),
    parts = [],
    central = [];
  let offset = 0;
  files.forEach(([name, text]) => {
    const nm = enc.encode(name),
      data = enc.encode(text),
      crc = crc32(data),
      h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true); // UTF-8 names
    h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true);
    h.setUint32(22, data.length, true);
    h.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(h.buffer), nm, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, nm.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), nm);
    offset += 30 + nm.length + data.length;
  });
  const csize = central.reduce((a, b) => a + b.length, 0),
    e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, csize, true);
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

// ---------- .xlsx ----------
const XML_NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const xmlDoc = (s) => new DOMParser().parseFromString(s, 'application/xml');
const byTag = (node, tag) => [...node.getElementsByTagNameNS('*', tag)];
const colIndex = (ref) => {
  const letters = String(ref).replace(/\d+$/, '');
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};
const colName = (i) => {
  let s = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
};
async function parseXlsx(buf) {
  const z = await unzipFiles(buf);
  // first sheet: workbook.xml → its relationship → sheet path
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = await z.text('xl/workbook.xml'),
    rels = await z.text('xl/_rels/workbook.xml.rels');
  if (!wb) throw new Error('not-xlsx');
  if (rels) {
    const first = byTag(xmlDoc(wb), 'sheet')[0],
      rid = first && (first.getAttribute('r:id') || first.getAttributeNS('*', 'id'));
    const rel = byTag(xmlDoc(rels), 'Relationship').find((r) => r.getAttribute('Id') === rid);
    if (rel) {
      const t = rel.getAttribute('Target').replace(/^\//, '');
      sheetPath = t.startsWith('xl/') ? t : 'xl/' + t;
    }
  }
  const sstXml = await z.text('xl/sharedStrings.xml'),
    shared = sstXml
      ? byTag(xmlDoc(sstXml), 'si').map((si) =>
          byTag(si, 't')
            .filter((t) => !t.parentNode || t.parentNode.localName !== 'rPh') // skip phonetic hints
            .map((t) => t.textContent)
            .join('')
        )
      : [];
  const sheet = await z.text(sheetPath);
  if (!sheet) throw new Error('no-sheet');
  const rows = [];
  byTag(xmlDoc(sheet), 'row').forEach((r, ri) => {
    const rn = Number(r.getAttribute('r')) - 1;
    const row = [];
    byTag(r, 'c').forEach((c, ci) => {
      const ref = c.getAttribute('r'),
        i = ref ? colIndex(ref) : ci,
        t = c.getAttribute('t'),
        v = byTag(c, 'v')[0];
      let val = '';
      if (t === 's') val = shared[Number(v && v.textContent)] ?? '';
      else if (t === 'inlineStr')
        val = byTag(c, 't')
          .map((x) => x.textContent)
          .join('');
      else if (t === 'b') val = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
      else if (v) {
        val = v.textContent;
        // whole numbers stored as 9.8765E+9 (phone numbers) → plain digits
        if (/^-?\d+(\.\d+)?E[+-]?\d+$/i.test(val) && Number.isInteger(+val))
          val = BigInt(Math.round(+val)).toString();
      }
      row[i] = val;
    });
    rows[Number.isFinite(rn) && rn >= 0 ? rn : ri] = row;
  });
  return Array.from(rows, (r) => Array.from(r || [], (v) => (v == null ? '' : String(v))));
}
function buildXlsx(rows, sheetName = 'Sheet1') {
  const esc = (s) =>
    String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const widths = (rows[0] || []).map((_, c) =>
    Math.min(60, Math.max(10, ...rows.map((r) => String(r[c] ?? '').length + 2)))
  );
  const sheetRows = rows
    .map(
      (r, ri) =>
        `<row r="${ri + 1}">${r
          .map((v, ci) => {
            const ref = colName(ci) + (ri + 1),
              s = ri === 0 ? ' s="1"' : '';
            if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
            return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${esc(v ?? '')}</t></is></c>`;
          })
          .join('')}</row>`
    )
    .join('');
  const files = [
    [
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ],
    [
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      'xl/workbook.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${XML_NS_MAIN}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(sheetName.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ],
    [
      'xl/styles.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${XML_NS_MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ],
    [
      'xl/worksheets/sheet1.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${XML_NS_MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${sheetRows}</sheetData></worksheet>`,
    ],
  ];
  return zipFiles(files);
}

// ---------- public helpers ----------
async function readSheetFile(file) {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.xls') && !name.endsWith('.xlsx')) throw new Error('old-xls');
  let rows;
  if (name.endsWith('.xlsx') || name.endsWith('.xlsm'))
    rows = await parseXlsx(await file.arrayBuffer());
  else if (name.endsWith('.csv') || name.endsWith('.txt') || file.type === 'text/csv')
    rows = parseCsv(await file.text());
  else throw new Error('type');
  // drop empty rows and trim cells
  return rows
    .map((r) => (r || []).map((v) => String(v ?? '').trim()))
    .filter((r) => r.some((v) => v !== ''));
}
function downloadSheet(filename, rows, format) {
  const blob =
    format === 'csv'
      ? new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' })
      : buildXlsx(rows, filename.replace(/\.[^.]+$/, ''));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}
