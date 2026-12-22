// Prenos datotek iz zasebne shrambe: javne slike (javno/) za vse, priloge samo za prijavljene s pravicami
import { Readable } from 'node:stream';
import { parseUrl, send, json } from '../lib/util.js';
import { readFile } from '../lib/files.js';
import { currentUser } from '../lib/auth.js';

export default async function handler(req, res) {
  const { q } = parseUrl(req);
  const p = String(q.p || '').replace(/^\/+/, '');
  const folder = p.split('/')[0];
  if (!p || p.includes('..') || !['javno', 'povprasevanja', 'prijave'].includes(folder)) return send(res, 404, 'Ni najdeno');
  if (folder !== 'javno') {
    const u = await currentUser(req).catch(() => null);
    if (!u || u.status !== 'aktiven' || !u.sekcije.includes(folder)) return json(res, 403, { ok: false, napaka: 'Ni dostopa.' });
  }
  const f = await readFile(p).catch((e) => { console.error('blob get', e.message); return null; });
  if (!f) return send(res, 404, 'Ni najdeno');
  res.statusCode = 200;
  res.setHeader('Content-Type', f.contentType || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (folder === 'javno') res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000, immutable');
  else {
    res.setHeader('Cache-Control', 'private, no-store');
    const name = p.split('/').pop().replace(/-[A-Za-z0-9]{20,}(\.\w+)$/, '$1');
    res.setHeader('Content-Disposition', `${q.dl ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`);
  }
  if (f.buffer) return res.end(f.buffer);
  Readable.fromWeb(f.stream).pipe(res);
}
