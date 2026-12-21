/**
 * "PDF" export: opens a clean printable report in a new tab and starts the print dialog.
 * Choose "Save as PDF" as the printer. (Done in the browser so every Turkmen letter prints correctly.)
 */
export type Report = {
  title: string; subtitle?: string; head: string[]; rows: string[][]; numCols?: number[]; sheetName?: string;
  summary?: [string, string][]; sections?: { title: string; head: string[]; rows: string[][]; numCols?: number[]; sheet?: string }[];
};
const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const table = (head: string[], rows: string[][], num: number[] = []) =>
  `<table><thead><tr>${head.map((h, i) => `<th class="${num.includes(i) ? 'n' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${num.includes(i) ? 'n' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}">Maglumat ýok</td></tr>`}</tbody></table>`;

export function printReport(r: Report) {
  const w = window.open('', '_blank');
  if (!w) { alert('Brauzer täze penjirä rugsat bermedi. Pop-up rugsat beriň.'); return; }
  const now = new Date().toLocaleString('ru-RU');
  const html = `<!doctype html><html lang="tk"><head><meta charset="utf-8"><title>${esc(r.title)}</title><style>
    *{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:18px;font-size:11px}
    .top{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:2px solid #14213d;padding-bottom:10px;margin-bottom:12px}
    .top img{height:54px;border-radius:6px}.top h1{font-size:18px;margin:0 0 3px}.top p{margin:0;color:#555}.meta{text-align:right;color:#555;font-size:10px}
    h2{font-size:13px;margin:16px 0 6px}.sum{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}.sum div{border:1px solid #ccd;border-radius:6px;padding:5px 9px}.sum b{display:block;font-size:13px}
    table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbc;padding:3px 5px;text-align:left;vertical-align:top}th{background:#e8ecf5;font-size:10px}td.n,th.n{text-align:right;white-space:nowrap}
    tr{page-break-inside:avoid}thead{display:table-header-group}.bar{background:#eef;padding:8px;margin-bottom:10px;border-radius:6px}
    @media print{.bar{display:none}body{padding:0}@page{margin:12mm}}
  </style></head><body>
  <div class="bar">Çap etmek penjiresinde <b>“Save as PDF”</b> (PDF hökmünde sakla) saýlaň. <button onclick="window.print()">Çap et / PDF</button></div>
  <div class="top"><div><h1>${esc(r.title)}</h1><p>${esc(r.subtitle || '')}</p></div><div style="text-align:right"><img id="lg" src="${location.origin}/takykmetal.png" alt="Takyk Metal"><div class="meta">${esc(now)}</div></div></div>
  ${r.summary?.length ? `<div class="sum">${r.summary.map(([k, v]) => `<div>${esc(k)}<b>${esc(v)}</b></div>`).join('')}</div>` : ''}
  ${r.head.length ? table(r.head, r.rows, r.numCols) : ''}
  ${(r.sections || []).map(s => `<h2>${esc(s.title)}</h2>${table(s.head, s.rows, s.numCols)}`).join('')}
  <script>var i=document.getElementById('lg'),done=false;function go(){if(done)return;done=true;setTimeout(function(){window.print()},250)}
  if(i&&!i.complete){i.onload=go;i.onerror=go;setTimeout(go,1500)}else go();</script></body></html>`;
  w.document.open(); w.document.write(html); w.document.close();
}
