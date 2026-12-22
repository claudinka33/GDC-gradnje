// Seje in pravice v CMS
import { cookies, verify, fail } from './util.js';
import { one } from './db.js';

export const SEKCIJE = {
  povprasevanja: 'Povpraševanja',
  prijave: 'Prijave na delo',
  zaposlitve: 'Zaposlitve',
  reference: 'Reference',
  mnenja: 'Mnenja',
  obvestilo: 'Obvestilo na strani',
  nastavitve: 'Podatki podjetja',
  uporabniki: 'Uporabniki',
};

export const adminEmails = () => String(process.env.ADMIN_EMAILS || '').toLowerCase().split(/[,;\s]+/).filter(Boolean);

export async function currentUser(req) {
  const s = verify(cookies(req).gdc_s);
  if (!s?.uid) return null;
  const u = await one(`SELECT id, email, ime, vloga, status, pravice FROM uporabniki WHERE id=$1`, [s.uid]);
  if (!u) return null;
  return { ...u, sekcije: u.vloga === 'admin' ? Object.keys(SEKCIJE) : (u.pravice || []).filter((p) => p !== 'uporabniki') };
}

export async function requireUser(req, sekcija) {
  const u = await currentUser(req);
  if (!u) throw fail(401, 'Prijavite se.');
  if (u.status !== 'aktiven') throw fail(403, u.status === 'caka' ? 'Vaš dostop še čaka na odobritev.' : 'Dostop je onemogočen.');
  if (sekcija && !u.sekcije.includes(sekcija)) throw fail(403, 'Za ta razdelek nimate pravic.');
  return u;
}

// Zaščita pred CSRF: spremembe sprejmemo samo z istega izvora in kot JSON
export function sameOrigin(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  const o = req.headers.origin;
  const h = req.headers['x-forwarded-host'] || req.headers.host;
  if (o && h && new URL(o).host !== h) throw fail(403, 'Neveljaven izvor zahtevka.');
  const ct = String(req.headers['content-type'] || '');
  if (!ct.includes('application/json')) throw fail(415, 'Pričakovan JSON.');
}
