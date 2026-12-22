// Obrazci na strani: nalaganje prilog, povpraševanje, prijava na delo, mnenje
import { handleUpload } from '@vercel/blob/client';
import { q, one, settings } from '../lib/db.js';
import { wrap, json, readBody, parseUrl, fail, isEmail, clientIp, origin } from '../lib/util.js';
import { TIPI, MAX_MB, validateAttachments, blobConfigured } from '../lib/files.js';
import { currentUser } from '../lib/auth.js';
import * as M from '../lib/mail.js';

const str = (v, max = 2000) => String(v ?? '').trim().slice(0, max);
const recipients = (s) => String(s.splosno.email_obrazci || s.splosno.email || '').split(/[,;\s]+/).filter(isEmail);

async function guard(body, req, table) {
  if (str(body.web)) throw Object.assign(fail(200, 'ok'), { spam: true });
  if (Number(body.t || 0) < 2500) throw fail(400, 'Obrazec je bil oddan prehitro. Poskusite znova.');
  const ip = clientIp(req);
  const r = await one(`SELECT count(*)::int AS n FROM ${table} WHERE ip=$1 AND ustvarjeno > now() - interval '10 minutes'`, [ip]);
  if (r && r.n >= 5) throw fail(429, 'Preveč oddaj v kratkem času. Poskusite čez nekaj minut ali nas pokličite.');
  return ip;
}

async function notify(table, id, mails) {
  const res = [];
  for (const m of mails) res.push(await M.sendMail(m));
  const posta = { poslano: res.map((r) => r.ok), napake: res.filter((r) => !r.ok).map((r) => r.napaka) };
  await q(`UPDATE ${table} SET posta=$2::jsonb WHERE id=$1`, [id, JSON.stringify(posta)]);
  return posta;
}

async function povprasevanje(req, res, b) {
  const ip = await guard(b, req, 'povprasevanja');
  const p = { ime: str(b.ime, 120), email: str(b.email, 160), telefon: str(b.telefon, 40), podjetje: str(b.podjetje, 160), storitev: str(b.storitev, 120), lokacija: str(b.lokacija, 160), sporocilo: str(b.sporocilo, 8000) };
  if (!p.ime || !isEmail(p.email) || !p.sporocilo) throw fail(400, 'Izpolnite ime, veljaven e-naslov in opis projekta.');
  if (!b.soglasje) throw fail(400, 'Potrdite soglasje za obdelavo podatkov.');
  p.priloge = await validateAttachments(b.priloge, 'povprasevanja');
  const row = await one(`INSERT INTO povprasevanja (ime,email,telefon,podjetje,storitev,lokacija,sporocilo,priloge,ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) RETURNING id`,
    [p.ime, p.email, p.telefon, p.podjetje, p.storitev, p.lokacija, p.sporocilo, JSON.stringify(p.priloge), ip]);
  const s = await settings();
  const { attachments, vse } = await M.attachFiles(p.priloge);
  const to = recipients(s);
  const a = M.tplPovprasevanjePodjetje(p, s, `${origin(req)}/admin#povprasevanja/${row.id}`, vse);
  const c = M.tplPovprasevanjeStranka(p, s);
  const posta = await notify('povprasevanja', row.id, [
    ...(to.length ? [{ to, subject: a.subject, html: a.html, replyTo: p.email, attachments: vse ? attachments : undefined }] : []),
    { to: p.email, subject: c.subject, html: c.html, replyTo: s.splosno.email },
  ]);
  json(res, 200, { ok: true, id: row.id, potrditev: posta.poslano[posta.poslano.length - 1] === true });
}

async function prijava(req, res, b) {
  const ip = await guard(b, req, 'prijave');
  const p = { ime: str(b.ime, 120), email: str(b.email, 160), telefon: str(b.telefon, 40), sporocilo: str(b.sporocilo, 6000) };
  if (!p.ime || !isEmail(p.email) || !p.telefon) throw fail(400, 'Izpolnite ime, telefon in veljaven e-naslov.');
  if (!b.soglasje) throw fail(400, 'Potrdite soglasje za obdelavo podatkov.');
  let job = null;
  if (b.zaposlitev_id) job = await one(`SELECT id, naziv FROM zaposlitve WHERE id=$1 AND aktivno`, [Number(b.zaposlitev_id) || 0]);
  p.zaposlitev = job?.naziv || '';
  p.priloge = await validateAttachments(b.priloge, 'prijave');
  const row = await one(`INSERT INTO prijave (zaposlitev_id,zaposlitev,ime,email,telefon,sporocilo,priloge,ip) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8) RETURNING id`,
    [job?.id || null, p.zaposlitev || 'Spontana prijava', p.ime, p.email, p.telefon, p.sporocilo, JSON.stringify(p.priloge), ip]);
  const s = await settings();
  const { attachments, vse } = await M.attachFiles(p.priloge);
  const to = recipients(s);
  const a = M.tplPrijavaPodjetje(p, s, `${origin(req)}/admin#prijave/${row.id}`, vse);
  const c = M.tplPrijavaKandidat(p, s);
  await notify('prijave', row.id, [
    ...(to.length ? [{ to, subject: a.subject, html: a.html, replyTo: p.email, attachments: vse ? attachments : undefined }] : []),
    { to: p.email, subject: c.subject, html: c.html, replyTo: s.splosno.email },
  ]);
  json(res, 200, { ok: true, id: row.id });
}

async function mnenje(req, res, b) {
  const ip = await guard(b, req, 'mnenja');
  const m = { ime: str(b.ime, 120), podjetje: str(b.podjetje, 160), besedilo: str(b.besedilo, 1500), ocena: Math.round(Number(b.ocena)) };
  if (!(m.ocena >= 1 && m.ocena <= 5)) throw fail(400, 'Izberite oceno z zvezdicami.');
  if (!m.ime || !m.besedilo) throw fail(400, 'Vpišite ime in mnenje.');
  if (!b.soglasje) throw fail(400, 'Potrdite soglasje za objavo.');
  const row = await one(`INSERT INTO mnenja (ime,podjetje,ocena,besedilo,ip) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [m.ime, m.podjetje, m.ocena, m.besedilo, ip]);
  const s = await settings();
  const to = recipients(s);
  if (to.length) { const t = M.tplMnenje(m, s, `${origin(req)}/admin#mnenja`); await M.sendMail({ to, subject: t.subject, html: t.html }); }
  json(res, 200, { ok: true, id: row.id });
}

async function upload(req, res, b) {
  if (!blobConfigured()) throw fail(503, 'Nalaganje datotek trenutno ni na voljo. Pošljite obrazec brez prilog ali nam priloge pošljite po e-pošti.');
  const result = await handleUpload({
    body: b, request: req,
    onBeforeGenerateToken: async (pathname) => {
      const folder = pathname.split('/')[0];
      const t = TIPI[folder];
      const ext = pathname.split('.').pop().toLowerCase();
      if (!t || pathname.includes('..') || !t.ext.includes(ext)) throw fail(400, 'Ta vrsta datoteke ni dovoljena.');
      if (folder === 'javno') {
        const u = await currentUser(req);
        if (!u || u.status !== 'aktiven' || !u.sekcije.includes('reference')) throw fail(403, 'Ni pravic za nalaganje slik.');
      }
      return { allowedContentTypes: t.mime, maximumSizeInBytes: MAX_MB * 1024 * 1024, addRandomSuffix: true, validUntil: Date.now() + 15 * 60 * 1000 };
    },
  });
  json(res, 200, result);
}

export default wrap(async (req, res) => {
  if (req.method !== 'POST') throw fail(405, 'Samo POST.');
  const { q: query } = parseUrl(req);
  const a = query.a;
  let b;
  try { b = await readBody(req); } catch (e) { throw e; }
  try {
    if (a === 'upload') return await upload(req, res, b);
    if (a === 'povprasevanje') return await povprasevanje(req, res, b);
    if (a === 'prijava') return await prijava(req, res, b);
    if (a === 'mnenje') return await mnenje(req, res, b);
  } catch (e) {
    if (e.spam) return json(res, 200, { ok: true });
    throw e;
  }
  throw fail(404, 'Neznan obrazec.');
});
