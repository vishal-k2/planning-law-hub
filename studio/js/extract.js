// Text extraction in the browser: PDF (pdf.js), PPTX and DOCX (JSZip), legacy PPT (CFB), images and plain text.
// Pages with no usable text (scans, photos, handwritten notes) are flagged `ocr: true` so Claude can read them later.
import * as pdfjs from '../lib/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('../lib/pdf.worker.min.mjs', import.meta.url).href;

const JSZip = () => window.JSZip;
const MIN_TEXT = 30;           // fewer real characters than this on a page = treat it as a scan
const OCR_SIDE = 1600;         // long side of page images sent to Claude

export function kindOf(name, type = '') {
  const n = name.toLowerCase();
  const ext = n.includes('.') ? n.split('.').pop() : '';
  if (ext === 'pdf' || type === 'application/pdf') return 'pdf';
  if (ext === 'pptx') return 'pptx';
  if (ext === 'ppt') return 'ppt';
  if (ext === 'docx') return 'docx';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'].includes(ext) || /^image\/(jpeg|png|webp|gif|bmp)/.test(type)) return 'image';
  if (['heic', 'heif'].includes(ext)) return 'heic';
  if (['txt', 'md', 'markdown', 'csv', 'tsv', 'json'].includes(ext) || type.startsWith('text/plain')) return 'text';
  if (['html', 'htm'].includes(ext)) return 'html';
  if (ext === 'doc') return 'doc';
  return 'other';
}

const realLen = s => (s || '').replace(/\s+/g, '').length;
const tidy = s => (s || '').replace(/\u0000/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

export async function extract(file) {
  const kind = kindOf(file.name, file.type);
  if (kind === 'pdf') return extractPdf(file);
  if (kind === 'pptx') return extractPptx(file);
  if (kind === 'ppt') return extractPpt(file);
  if (kind === 'docx') return extractDocx(file);
  if (kind === 'image') return { kind, pages: [{ n: 1, text: '', ocr: true }] };
  if (kind === 'text') return { kind, pages: [{ n: 1, text: tidy(await file.text()), ocr: false }] };
  if (kind === 'html') {
    const d = new DOMParser().parseFromString(await file.text(), 'text/html');
    d.querySelectorAll('script,style,noscript').forEach(e => e.remove());
    return { kind, pages: [{ n: 1, text: tidy(d.body ? d.body.innerText || d.body.textContent : ''), ocr: false }] };
  }
  if (kind === 'heic') return { kind, pages: [], error: 'HEIC photos cannot be read in the browser. Save them as JPG (on iPhone: Settings > Camera > Formats > Most Compatible) and upload again.' };
  if (kind === 'doc') return { kind, pages: [], error: 'Old .doc files cannot be read here. Save it as PDF or DOCX and upload again.' };
  return { kind, pages: [], error: 'This file type is not supported. Upload PDF, PPT, PPTX, DOCX, images or text.' };
}

// ---------------------------------------------------------------- PDF
// pdf.js 6 closes a document through its loading task
export function closePdf(pdf) {
  try { return typeof pdf.destroy === 'function' ? pdf.destroy() : pdf.loadingTask && pdf.loadingTask.destroy(); } catch (e) { return null; }
}
export async function openPdf(blob) {
  const data = new Uint8Array(await blob.arrayBuffer());
  return pdfjs.getDocument({ data, isEvalSupported: false }).promise;
}

async function extractPdf(file) {
  const pdf = await openPdf(file);
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    let s = '';
    for (const it of tc.items) {
      if (!('str' in it)) continue;
      s += it.str;
      s += it.hasEOL ? '\n' : (it.str && !/\s$/.test(it.str) ? ' ' : '');
    }
    const text = tidy(s.replace(/ +\n/g, '\n').replace(/ {2,}/g, ' '));
    pages.push({ n: i, text, ocr: realLen(text) < MIN_TEXT });
    page.cleanup();
  }
  await closePdf(pdf);
  return { kind: 'pdf', pages };
}

// ---------------------------------------------------------------- PPTX
const xml = s => new DOMParser().parseFromString(s, 'application/xml');
const tags = (node, name) => Array.from(node.getElementsByTagName(name));
function paraText(doc, pTag, tTag) {
  return tags(doc, pTag).map(p => tags(p, tTag).map(t => t.textContent).join('')).filter(x => x.trim()).join('\n');
}
function relsOf(doc) {
  const m = {};
  for (const r of tags(doc, 'Relationship')) m[r.getAttribute('Id')] = { target: r.getAttribute('Target'), type: r.getAttribute('Type') || '' };
  return m;
}
function resolve(base, target) {
  const parts = base.split('/'); parts.pop();
  for (const seg of target.split('/')) { if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg); }
  return parts.join('/');
}

async function extractPptx(file) {
  const zip = await JSZip().loadAsync(file);
  let order = [];
  try {
    const pres = xml(await zip.file('ppt/presentation.xml').async('string'));
    const rels = relsOf(xml(await zip.file('ppt/_rels/presentation.xml.rels').async('string')));
    order = tags(pres, 'p:sldId').map(s => rels[s.getAttribute('r:id')]).filter(Boolean).map(r => resolve('ppt/presentation.xml', r.target));
  } catch (e) { order = []; }
  if (!order.length) order = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => +a.match(/(\d+)\.xml/)[1] - +b.match(/(\d+)\.xml/)[1]);
  const pages = [];
  let n = 0;
  for (const path of order) {
    const f = zip.file(path); if (!f) continue;
    n++;
    const doc = xml(await f.async('string'));
    let text = paraText(doc, 'a:p', 'a:t');
    let img = '';
    const rf = zip.file(path.replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels'));
    if (rf) {
      const rels = relsOf(xml(await rf.async('string')));
      for (const r of Object.values(rels)) {
        if (/notesSlide$/.test(r.type)) {
          const nf = zip.file(resolve(path, r.target));
          if (nf) {
            const nd = xml(await nf.async('string'));
            const nt = paraText(nd, 'a:p', 'a:t').split('\n').filter(l => !/^\d+$/.test(l.trim())).join('\n');
            if (realLen(nt) > 3) text += '\nSpeaker notes: ' + nt;
          }
        }
        if (/\/image$/.test(r.type) && /\.(png|jpe?g|gif|bmp|webp)$/i.test(r.target)) {
          const p = resolve(path, r.target), zf = zip.file(p);
          const size = zf && zf._data ? zf._data.uncompressedSize || 0 : 0;
          if (!img || size > (img.size || 0)) img = { path: p, size };
        }
      }
    }
    text = tidy(text);
    pages.push({ n, text, ocr: realLen(text) < 15 && !!img, img: img ? img.path : '' });
  }
  return { kind: 'pptx', pages };
}

// ---------------------------------------------------------------- legacy PPT (binary)
const PPT_SKIP = /^(click to edit master.*|click to add.*|second level|third level|fourth level|fifth level|[\d.]*\*)$/i;
export function pptText(bytes) {
  const CFB = globalThis.CFB;
  const cfb = CFB.read(bytes, { type: 'array' });
  const ent = CFB.find(cfb, 'PowerPoint Document') || CFB.find(cfb, '/PowerPoint Document');
  if (!ent) throw new Error('No PowerPoint Document stream');
  const b = ent.content instanceof Uint8Array ? ent.content : Uint8Array.from(ent.content);
  const u16 = (p) => b[p] | (b[p + 1] << 8);
  const u32 = (p) => (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0;
  const list = [];        // slide texts from SlideListWithText (instance 0)
  const extra = [];       // texts found inside slide drawings
  let cur = null;
  function walk(start, end, ctx) {
    let p = start;
    while (p + 8 <= end) {
      const vi = u16(p), ver = vi & 0xF, inst = vi >> 4, type = u16(p + 2), len = u32(p + 4), body = p + 8;
      if (body + len > end || len > end) break;
      if (ver === 0xF) {
        if (type === 0x03F8 || type === 0x0FF0 && inst === 1) { /* masters: skip */ }
        else if (type === 0x0FF0) { walk(body, body + len, inst === 0 ? 'slides' : inst === 2 ? 'notes' : 'other'); cur = null; }
        else if (type === 0x03EE) { const box = []; extra.push(box); walk(body, body + len, box); }
        else walk(body, body + len, ctx);
      } else if (type === 0x03F3 && ctx === 'slides') {
        cur = []; list.push(cur);
      } else if (type === 0x0FA0 || type === 0x0FA8) {
        let s = '';
        if (type === 0x0FA0) { for (let i = 0; i + 1 < len; i += 2) s += String.fromCharCode(u16(body + i)); }
        else { for (let i = 0; i < len; i++) s += String.fromCharCode(b[body + i]); }
        s = s.replace(/\r|\u000b/g, '\n').trim();
        if (s && !PPT_SKIP.test(s)) {
          if (ctx === 'slides' && cur) cur.push(s);
          else if (Array.isArray(ctx)) ctx.push(s);
        }
      }
      p = body + len;
    }
  }
  walk(0, b.length, null);
  const clean = arr => { const seen = new Set(); return arr.filter(x => { const k = x.replace(/\s+/g, ' '); if (seen.has(k)) return false; seen.add(k); return true; }); };
  const nList = list.flat().join('').length, nBox = extra.flat().join('').length;
  const primary = (nList >= nBox ? list : extra).map(clean);
  const seen = new Set(primary.flat().map(x => x.replace(/\s+/g, ' ')));
  const pages = primary.map((t, i) => ({ n: i + 1, text: tidy(t.join('\n')), ocr: false }));
  const more = (nList >= nBox ? extra : list).flat().filter(x => { const k = x.replace(/\s+/g, ' '); if (seen.has(k)) return false; seen.add(k); return true; });
  if (more.length) pages.push({ n: pages.length + 1, text: tidy('Other text on the slides:\n' + more.join('\n')), ocr: false });
  return pages;
}
async function extractPpt(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    const pages = pptText(bytes);
    if (!pages.some(p => realLen(p.text) > 20)) return { kind: 'ppt', pages, error: 'Almost no text found in this old .ppt file. If it is mostly pictures, save it as PDF and upload that instead.' };
    return { kind: 'ppt', pages };
  } catch (e) {
    return { kind: 'ppt', pages: [], error: 'Could not read this old .ppt file. Open it in PowerPoint or Google Slides and save it as PDF or PPTX, then upload again.' };
  }
}

// ---------------------------------------------------------------- DOCX
async function extractDocx(file) {
  const zip = await JSZip().loadAsync(file);
  const f = zip.file('word/document.xml');
  if (!f) return { kind: 'docx', pages: [], error: 'This DOCX has no document body.' };
  const doc = xml(await f.async('string'));
  const text = tidy(tags(doc, 'w:p').map(p => tags(p, 'w:t').map(t => t.textContent).join('')).join('\n'));
  // split long documents into ~3000-character "pages" so the reader can cite them
  const pages = [];
  let buf = '', n = 0;
  for (const para of text.split('\n')) {
    buf += para + '\n';
    if (buf.length > 3000) { pages.push({ n: ++n, text: tidy(buf), ocr: false }); buf = ''; }
  }
  if (buf.trim() || !pages.length) pages.push({ n: ++n, text: tidy(buf), ocr: false });
  return { kind: 'docx', pages };
}

// ---------------------------------------------------------------- images for Claude to read
async function canvasToB64(canvas) {
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.85));
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}
async function bitmapToB64(bmp) {
  const k = Math.min(1, OCR_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return canvasToB64(c);
}
// Returns base64 JPEG of one page of a stored file (PDF page, image file, or a slide's picture).
export async function pageImage(fileRec, page, pdfCache) {
  if (fileRec.kind === 'pdf') {
    let pdf = pdfCache && pdfCache.get(fileRec.id);
    if (!pdf) { pdf = await openPdf(fileRec.blob); if (pdfCache) pdfCache.set(fileRec.id, pdf); }
    const pg = await pdf.getPage(page.n);
    const v1 = pg.getViewport({ scale: 1 });
    const scale = Math.min(3, OCR_SIDE / Math.max(v1.width, v1.height));
    const vp = pg.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: g, viewport: vp }).promise;
    pg.cleanup();
    return canvasToB64(c);
  }
  if (fileRec.kind === 'image') return bitmapToB64(await createImageBitmap(fileRec.blob));
  if (fileRec.kind === 'pptx' && page.img) {
    const zip = await JSZip().loadAsync(fileRec.blob);
    const f = zip.file(page.img);
    if (!f) throw new Error('slide picture missing');
    return bitmapToB64(await createImageBitmap(await f.async('blob')));
  }
  throw new Error('No picture to read for this page');
}

// YouTube ids mentioned anywhere in a text
export function youtubeIds(text) {
  const out = new Map();
  const re = /(?:youtube\.com\/(?:watch\?(?:[^\s"'<>]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/g;
  let m;
  while ((m = re.exec(text))) if (!out.has(m[1])) out.set(m[1], m.index);
  return [...out.keys()];
}
