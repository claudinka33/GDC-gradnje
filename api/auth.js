// Prijava v CMS z Microsoft računom (Microsoft Entra ID, OpenID Connect)
import crypto from 'node:crypto';
import { one, q, settings, log } from '../lib/db.js';
import { wrap, json, redirect, parseUrl, cookies, setCookie, sign, verify, origin, isEmail, fail } from '../lib/util.js';
import { currentUser, adminEmails, SEKCIJE } from '../lib/auth.js';
import { sendMail, tplNovUporabnik } from '../lib/mail.js';

const TENANT = () => process.env.MS_TENANT_ID || 'common';
const AUTH = () => `https://login.microsoftonline.com/${TENANT()}/oauth2/v2.0`;
const msConfigured = () => !!(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET);
const redirectUri = (req) => origin(req) + '/auth/callback';
const DAN = 24 * 3600 * 1000;

function decodeJwt(t) { try { return JSON.parse(Buffer.from(String(t).split('.')[1], 'base64url').toString()); } catch { return null; } }

async function login(req, res) {
  if (!msConfigured()) throw fail(503, 'Prijava z Microsoftom še ni nastavljena (MS_CLIENT_ID, MS_CLIENT_SECRET).');
  const state = crypto.randomBytes(16).toString('base64url');
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const nonce = crypto.randomBytes(12).toString('base64url');
  const url = AUTH() + '/authorize?' + new URLSearchParams({
    client_id: process.env.MS_CLIENT_ID, response_type: 'code', redirect_uri: redirectUri(req), response_mode: 'query',
    scope: 'openid profile email', state, nonce, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
  });
  redirect(res, url, 302, { 'Set-Cookie': setCookie('gdc_oa', sign({ state, verifier, nonce, exp: Date.now() + 10 * 60 * 1000 }), { maxAge: 600, path: '/auth' }) });
}

async function callback(req, res) {
  const { q: p } = parseUrl(req);
  const back = (msg) => redirect(res, '/admin?napaka=' + encodeURIComponent(msg), 302, { 'Set-Cookie': setCookie('gdc_oa', '', { maxAge: 0, path: '/auth' }) });
  if (p.error) return back(p.error_description || 'Prijava preklicana.');
  const st = verify(cookies(req).gdc_oa);
  if (!st || st.state !== p.state || !p.code) return back('Prijava je potekla. Poskusite znova.');
  const r = await fetch(AUTH() + '/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.MS_CLIENT_ID, client_secret: process.env.MS_CLIENT_SECRET, grant_type: 'authorization_code', code: p.code, redirect_uri: redirectUri(req), code_verifier: st.verifier, scope: 'openid profile email' }),
  });
  const tok = await r.json().catch(() => ({}));
  if (!r.ok || !tok.id_token) { console.error('MS token', tok); return back('Microsoft prijave ni potrdil.'); }
  // id_token smo prejeli neposredno od Microsofta prek TLS z izmenjavo kode (zaupanja vreden kanal)
  const c = decodeJwt(tok.id_token);
  if (!c || c.aud !== process.env.MS_CLIENT_ID || c.nonce !== st.nonce || (c.exp && c.exp * 1000 < Date.now())) return back('Neveljaven odgovor prijave.');
  const email = String(c.email || c.preferred_username || '').toLowerCase();
  if (!isEmail(email)) return back('Microsoft račun nima e-naslova.');
  const msId = `${c.tid || ''}:${c.oid || c.sub}`;
  const ime = c.name || email;

  let u = await one(`SELECT * FROM uporabniki WHERE email=$1`, [email]);
  const isAdmin = adminEmails().includes(email);
  if (!u) {
    u = await one(`INSERT INTO uporabniki (email, ime, ms_id, vloga, status, pravice) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [email, ime, msId, isAdmin ? 'admin' : 'urednik', isAdmin ? 'aktiven' : 'caka', []]);
    await log(email, 'registracija', isAdmin ? 'admin iz ADMIN_EMAILS' : 'čaka na odobritev');
    if (!isAdmin) {
      const s = await settings();
      const admins = (await q(`SELECT email FROM uporabniki WHERE vloga='admin' AND status='aktiven'`)).map((x) => x.email);
      if (admins.length) { const t = tplNovUporabnik(u, s, origin(req) + '/admin#uporabniki'); await sendMail({ to: admins, subject: t.subject, html: t.html }); }
    }
  } else {
    // povezava z Microsoft računom ob prvi prijavi; pozneje mora račun ostati isti
    if (u.ms_id && u.ms_id !== msId) return back('Ta e-naslov je povezan z drugim Microsoft računom.');
    u = await one(`UPDATE uporabniki SET ms_id=$2, ime=COALESCE(NULLIF(ime,''),$3), zadnja_prijava=now()${isAdmin ? ", vloga='admin', status='aktiven'" : ''} WHERE id=$1 RETURNING *`, [u.id, msId, ime]);
  }
  if (u.status === 'aktiven') await log(email, 'prijava');
  redirect(res, '/admin', 302, { 'Set-Cookie': [setCookie('gdc_oa', '', { maxAge: 0, path: '/auth' }), setCookie('gdc_s', sign({ uid: u.id, exp: Date.now() + 7 * DAN }), { maxAge: 7 * 86400 })] });
}

export default wrap(async (req, res) => {
  const { q: p } = parseUrl(req);
  if (p.a === 'login') return login(req, res);
  if (p.a === 'callback') return callback(req, res);
  if (p.a === 'logout') return redirect(res, '/admin', 302, { 'Set-Cookie': setCookie('gdc_s', '', { maxAge: 0 }) });
  if (p.a === 'me') {
    const u = await currentUser(req).catch(() => null);
    return json(res, 200, { ok: true, uporabnik: u, sekcije: SEKCIJE, microsoft: msConfigured() });
  }
  throw fail(404, 'Ni najdeno.');
});
