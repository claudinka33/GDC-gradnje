// Skupna orodja za strežniške funkcije (Vercel, Node)
import crypto from 'node:crypto';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const slugify = (s) => String(s || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'vnos';

// Besedilo z odstavki in alinejami (vrstice, ki se začnejo z "- ") -> varen HTML
export function rich(text) {
  const blocks = String(text || '').replace(/\r/g, '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return blocks.map((b) => {
    const lines = b.split('\n');
    if (lines.every((l) => /^\s*[-•*]\s+/.test(l))) {
      return '<ul>' + lines.map((l) => '<li>' + esc(l.replace(/^\s*[-•*]\s+/, '')) + '</li>').join('') + '</ul>';
    }
    return '<p>' + lines.map(esc).join('<br>') + '</p>';
  }).join('');
}

export const plain = (text, n = 160) => {
  const t = String(text || '').replace(/\s+/g, ' ').replace(/^[-•*]\s*/, '').trim();
  return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t;
};

export function parseUrl(req) {
  const u = new URL(req.url, 'http://x');
  return { path: u.pathname, q: Object.fromEntries(u.searchParams) };
}

export function origin(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, '');
  const h = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const proto = req.headers['x-forwarded-proto'] || (String(h).startsWith('localhost') ? 'http' : 'https');
  return proto + '://' + h;
}

// Kanonični naslov za SEO: vedno glavna domena, ko je nastavljena
export const canonicalBase = (req) => (process.env.CANONICAL_URL || process.env.SITE_URL || origin(req)).replace(/\/$/, '');

export async function readBody(req) {
  if (req.body !== undefined && req.body !== null && typeof req.body !== 'string' && !Buffer.isBuffer(req.body)) return req.body;
  let raw = '';
  if (typeof req.body === 'string') raw = req.body;
  else if (Buffer.isBuffer(req.body)) raw = req.body.toString('utf8');
  else {
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 1e6) throw Object.assign(new Error('Prevelik zahtevek'), { status: 413 }); chunks.push(c); }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw Object.assign(new Error('Neveljaven JSON'), { status: 400 }); }
}

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  if (typeof body === 'object' && body !== null && !Buffer.isBuffer(body)) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
  } else res.end(body);
}
export const json = (res, status, body) => send(res, status, body, { 'Cache-Control': 'no-store' });

export function redirect(res, to, status = 302, headers = {}) {
  res.statusCode = status; res.setHeader('Location', to);
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end();
}

export function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
export function setCookie(name, value, { maxAge, path = '/', httpOnly = true } = {}) {
  const secure = process.env.NODE_ENV === 'test' || process.env.LOCAL_DEV ? '' : '; Secure';
  return `${name}=${encodeURIComponent(value)}; Path=${path}; SameSite=Lax${httpOnly ? '; HttpOnly' : ''}${secure}${maxAge !== undefined ? '; Max-Age=' + maxAge : ''}`;
}

// ---------- podpisovanje sej ----------
export function secret() {
  const s = process.env.SESSION_SECRET || (process.env.MS_CLIENT_SECRET ? crypto.createHmac('sha256', 'gdc-seja').update(process.env.MS_CLIENT_SECRET).digest('hex') : '');
  return s;
}
const b64u = (b) => Buffer.from(b).toString('base64url');
export function sign(obj) {
  const s = secret(); if (!s) throw new Error('Seja ni nastavljena (manjka MS_CLIENT_SECRET ali SESSION_SECRET).');
  const p = b64u(JSON.stringify(obj));
  return p + '.' + crypto.createHmac('sha256', s).update(p).digest('base64url');
}
export function verify(tok) {
  const s = secret(); if (!s || !tok || !tok.includes('.')) return null;
  const [p, sig] = tok.split('.');
  const exp = crypto.createHmac('sha256', s).update(p).digest('base64url');
  if (sig.length !== exp.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(exp))) return null;
  try { const o = JSON.parse(Buffer.from(p, 'base64url').toString()); if (o.exp && o.exp < Date.now()) return null; return o; } catch { return null; }
}

export const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

export const isEmail = (s) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(String(s || '').trim());

export function fail(status, msg) { return Object.assign(new Error(msg), { status }); }

export function wrap(fn) {
  return async (req, res) => {
    try { await fn(req, res); }
    catch (e) {
      const st = e.status || 500;
      if (!e.status) console.error(e);
      if (!res.headersSent) json(res, st, { ok: false, napaka: e.status ? e.message : 'Prišlo je do napake na strežniku. Poskusite znova ali nas pokličite.' });
    }
  };
}
