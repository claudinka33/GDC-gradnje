// Datoteke: zasebna shramba Vercel Blob (BLOB_READ_WRITE_TOKEN)
import { get, head, del } from '@vercel/blob';

export const blobConfigured = () => !!process.env.BLOB_READ_WRITE_TOKEN;

// Dovoljene vrste prilog
export const TIPI = {
  povprasevanja: {
    ext: ['jpg', 'jpeg', 'png', 'pdf', 'xls', 'xlsx'],
    mime: ['image/jpeg', 'image/png', 'application/pdf', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  },
  prijave: {
    ext: ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'],
    mime: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png'],
  },
  javno: { ext: ['jpg', 'jpeg', 'png', 'webp'], mime: ['image/jpeg', 'image/png', 'image/webp'] },
};
export const MAX_MB = 15;
export const MAX_DATOTEK = 10;

const testStore = new Map();
export function setTestBlob(map) { for (const [k, v] of Object.entries(map)) testStore.set(k, v); }

export async function exists(pathname) {
  if (testStore.size) return testStore.has(pathname) ? { size: testStore.get(pathname).length, contentType: 'application/octet-stream' } : null;
  try { const h = await head(pathname); return { size: h.size, contentType: h.contentType }; } catch { return null; }
}

export async function readFile(pathname) {
  if (testStore.size) { const b = testStore.get(pathname); return b ? { stream: null, buffer: b, contentType: 'application/octet-stream', size: b.length } : null; }
  const r = await get(pathname, { access: 'private' });
  if (!r || r.statusCode !== 200) return null;
  return { stream: r.stream, contentType: r.blob.contentType, size: r.blob.size, etag: r.blob.etag };
}

export async function readBuffer(pathname) {
  const f = await readFile(pathname); if (!f) return null;
  if (f.buffer) return f.buffer;
  const ab = await new Response(f.stream).arrayBuffer();
  return Buffer.from(ab);
}

export async function removeFile(pathname) { if (!testStore.size && blobConfigured()) try { await del(pathname); } catch {} }

// Preveri priloge, ki jih je brskalnik že naložil: pot mora biti v pravi mapi in datoteka mora obstajati
export async function validateAttachments(list, folder) {
  if (!Array.isArray(list) || !list.length) return [];
  if (list.length > MAX_DATOTEK) throw Object.assign(new Error(`Največ ${MAX_DATOTEK} prilog.`), { status: 400 });
  const out = [];
  for (const a of list) {
    const p = String(a?.pathname || '');
    const ext = p.split('.').pop().toLowerCase();
    if (!p.startsWith(folder + '/') || p.includes('..') || !TIPI[folder].ext.includes(ext)) throw Object.assign(new Error('Neveljavna priloga.'), { status: 400 });
    const h = await exists(p);
    if (!h) throw Object.assign(new Error('Priloga se ni naložila v celoti. Poskusite znova.'), { status: 400 });
    out.push({ pathname: p, ime: String(a.ime || p.split('/').pop()).slice(0, 160), velikost: h.size, tip: h.contentType });
  }
  return out;
}
