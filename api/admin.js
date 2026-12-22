// API za CMS (zaščiteno s prijavo in pravicami po razdelkih)
import { q, one, log, PRIVZETO, dbConfigured } from '../lib/db.js';
import { wrap, json, readBody, parseUrl, fail, slugify, isEmail } from '../lib/util.js';
import { requireUser, sameOrigin, SEKCIJE, adminEmails } from '../lib/auth.js';
import { blobConfigured, removeFile } from '../lib/files.js';
import { mailConfigured, sendMail } from '../lib/mail.js';

const s = (v, max = 20000) => (v === undefined || v === null ? null : String(v).trim().slice(0, max));
const b = (v) => v === true || v === 'true' || v === 1 || v === 'on';
const n = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
const d = (v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : null);
const arr = (v) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, 400)).filter(Boolean).slice(0, 40) : []);

async function uniqueSlug(table, base, id) {
  let slug = slugify(base), i = 1;
  while (await one(`SELECT 1 FROM ${table} WHERE slug=$1 AND id<>$2`, [slug, id || 0])) slug = slugify(base) + '-' + ++i;
  return slug;
}

const STATUSI = ['novo', 'v obdelavi', 'zaključeno', 'arhiv'];

// ---------- razdelki ----------
const H = {
  async pregled(req, u) {
    const c = async (sql) => (await one(sql))?.n ?? 0;
    return {
      stevilke: {
        povprasevanja_nova: u.sekcije.includes('povprasevanja') ? await c(`SELECT count(*)::int n FROM povprasevanja WHERE status='novo'`) : null,
        prijave_nove: u.sekcije.includes('prijave') ? await c(`SELECT count(*)::int n FROM prijave WHERE status='novo'`) : null,
        mnenja_caka: u.sekcije.includes('mnenja') ? await c(`SELECT count(*)::int n FROM mnenja WHERE status='caka'`) : null,
        zaposlitve_aktivne: await c(`SELECT count(*)::int n FROM zaposlitve WHERE aktivno AND (rok IS NULL OR rok >= CURRENT_DATE)`),
        reference: await c(`SELECT count(*)::int n FROM reference WHERE objavljeno`),
        uporabniki_caka: u.vloga === 'admin' ? await c(`SELECT count(*)::int n FROM uporabniki WHERE status='caka'`) : null,
      },
      sistem: {
        baza: dbConfigured(), datoteke: blobConfigured(), eposta: mailConfigured(),
        posiljatelj: process.env.MAIL_FROM || 'GDC Gradnje <splet@gdc-gradnje.si> (privzeto)',
        microsoft: !!(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET),
        domena: process.env.CANONICAL_URL || process.env.SITE_URL || '(ni nastavljena – uporablja se trenutni naslov)',
      },
      zadnja: u.sekcije.includes('povprasevanja') ? await q(`SELECT id, ime, storitev, status, ustvarjeno FROM povprasevanja ORDER BY ustvarjeno DESC LIMIT 5`) : [],
    };
  },

  // povpraševanja in prijave
  async inbox(req, u, table, p, body) {
    const id = n(p.id);
    if (req.method === 'GET') {
      if (id) { const r = await one(`SELECT * FROM ${table} WHERE id=$1`, [id]); if (!r) throw fail(404, 'Ni najdeno.'); return r; }
      const where = []; const args = [];
      if (p.status) { args.push(p.status); where.push(`status=$${args.length}`); } else where.push(`status<>'arhiv'`);
      if (p.iskanje) { args.push('%' + p.iskanje + '%'); where.push(`(ime ILIKE $${args.length} OR email ILIKE $${args.length} OR coalesce(${table === 'prijave' ? 'zaposlitev' : 'storitev'},'') ILIKE $${args.length})`); }
      return q(`SELECT id, ime, email, telefon, ${table === 'prijave' ? 'zaposlitev' : 'storitev, lokacija, podjetje'}, status, jsonb_array_length(priloge) AS st_prilog, ustvarjeno FROM ${table} WHERE ${where.join(' AND ')} ORDER BY ustvarjeno DESC LIMIT 300`, args);
    }
    if (!id) throw fail(400, 'Manjka id.');
    if (req.method === 'PUT') {
      if (body.status && !STATUSI.includes(body.status)) throw fail(400, 'Neveljaven status.');
      const r = await one(`UPDATE ${table} SET status=COALESCE($2,status), opomba=COALESCE($3,opomba) WHERE id=$1 RETURNING *`, [id, s(body.status), s(body.opomba, 4000)]);
      await log(u.email, `${table}: posodobitev #${id}`, body.status || '');
      return r;
    }
    if (req.method === 'DELETE') {
      const r = await one(`DELETE FROM ${table} WHERE id=$1 RETURNING priloge`, [id]);
      for (const a of r?.priloge || []) await removeFile(a.pathname);
      await log(u.email, `${table}: izbris #${id}`);
      return { ok: true };
    }
  },

  async zaposlitve(req, u, p, body) {
    const id = n(p.id);
    if (req.method === 'GET') return id ? one(`SELECT * FROM zaposlitve WHERE id=$1`, [id]) : q(`SELECT *, (SELECT count(*)::int FROM prijave WHERE zaposlitev_id=z.id) AS st_prijav FROM zaposlitve z ORDER BY aktivno DESC, vrstni_red, ustvarjeno DESC`);
    if (req.method === 'DELETE') { await q(`DELETE FROM zaposlitve WHERE id=$1`, [id]); await log(u.email, 'zaposlitev: izbris #' + id); return { ok: true }; }
    const naziv = s(body.naziv, 160);
    if (!naziv) throw fail(400, 'Vpišite naziv delovnega mesta.');
    const slug = await uniqueSlug('zaposlitve', s(body.slug) || naziv, id);
    const v = [naziv, slug, s(body.lokacija, 160), s(body.vrsta, 120), s(body.kratko, 300), s(body.opis), s(body.zahteve), s(body.nudimo), d(body.rok), b(body.aktivno), n(body.vrstni_red)];
    const r = req.method === 'POST'
      ? await one(`INSERT INTO zaposlitve (naziv,slug,lokacija,vrsta,kratko,opis,zahteve,nudimo,rok,aktivno,vrstni_red) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`, v)
      : await one(`UPDATE zaposlitve SET naziv=$1,slug=$2,lokacija=$3,vrsta=$4,kratko=$5,opis=$6,zahteve=$7,nudimo=$8,rok=$9,aktivno=$10,vrstni_red=$11,posodobljeno=now() WHERE id=$12 RETURNING *`, [...v, id]);
    if (!r) throw fail(404, 'Vnos ne obstaja.');
    await log(u.email, `zaposlitev: ${req.method === 'POST' ? 'nova' : 'urejanje'}`, naziv);
    return r;
  },

  async reference(req, u, p, body) {
    const id = n(p.id);
    if (req.method === 'GET') return id ? one(`SELECT * FROM reference WHERE id=$1`, [id]) : q(`SELECT * FROM reference ORDER BY vrstni_red, id`);
    if (req.method === 'DELETE') { await q(`DELETE FROM reference WHERE id=$1`, [id]); await log(u.email, 'referenca: izbris #' + id); return { ok: true }; }
    if (p.a === 'vrstni_red') {
      const ids = (body.ids || []).map(n);
      for (let i = 0; i < ids.length; i++) await q(`UPDATE reference SET vrstni_red=$2 WHERE id=$1`, [ids[i], i]);
      return { ok: true };
    }
    const naslov = s(body.naslov, 160);
    if (!naslov) throw fail(400, 'Vpišite naslov reference.');
    const slug = await uniqueSlug('reference', s(body.slug) || (body.lokacija && !slugify(naslov).includes(slugify(body.lokacija)) ? naslov + ' ' + body.lokacija : naslov), id);
    const v = [naslov, slug, s(body.kategorija, 80), s(body.lokacija, 120), s(body.leto, 20), s(body.kratko, 200), s(body.opis), s(body.slika, 400), JSON.stringify(arr(body.galerija)), b(body.objavljeno), b(body.izpostavljeno)];
    let r;
    if (req.method === 'POST') {
      const mx = await one(`SELECT coalesce(max(vrstni_red),-1)+1 AS m FROM reference`);
      r = await one(`INSERT INTO reference (naslov,slug,kategorija,lokacija,leto,kratko,opis,slika,galerija,objavljeno,izpostavljeno,vrstni_red) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12) RETURNING *`, [...v, mx.m]);
    } else r = await one(`UPDATE reference SET naslov=$1,slug=$2,kategorija=$3,lokacija=$4,leto=$5,kratko=$6,opis=$7,slika=$8,galerija=$9::jsonb,objavljeno=$10,izpostavljeno=$11,posodobljeno=now() WHERE id=$12 RETURNING *`, [...v, id]);
    if (!r) throw fail(404, 'Vnos ne obstaja.');
    await log(u.email, `referenca: ${req.method === 'POST' ? 'nova' : 'urejanje'}`, naslov);
    return r;
  },

  async mnenja(req, u, p, body) {
    const id = n(p.id);
    if (req.method === 'GET') return q(`SELECT id, ime, podjetje, ocena, besedilo, status, vrstni_red, ustvarjeno FROM mnenja ORDER BY (status='caka') DESC, vrstni_red, ustvarjeno DESC`);
    if (req.method === 'DELETE') { await q(`DELETE FROM mnenja WHERE id=$1`, [id]); await log(u.email, 'mnenje: izbris #' + id); return { ok: true }; }
    const st = s(body.status) || 'objavljeno';
    if (!['caka', 'objavljeno', 'zavrnjeno'].includes(st)) throw fail(400, 'Neveljaven status.');
    const ocena = Math.min(5, Math.max(1, n(body.ocena) || 5));
    if (!s(body.ime) || !s(body.besedilo)) throw fail(400, 'Ime in besedilo sta obvezna.');
    const v = [s(body.ime, 120), s(body.podjetje, 160), ocena, s(body.besedilo, 1500), st, n(body.vrstni_red)];
    const r = req.method === 'POST'
      ? await one(`INSERT INTO mnenja (ime,podjetje,ocena,besedilo,status,vrstni_red) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, v)
      : await one(`UPDATE mnenja SET ime=$1,podjetje=$2,ocena=$3,besedilo=$4,status=$5,vrstni_red=$6 WHERE id=$7 RETURNING *`, [...v, id]);
    if (!r) throw fail(404, 'Vnos ne obstaja.');
    await log(u.email, 'mnenje: ' + st, v[0]);
    return r;
  },

  async nastavitve(req, u, p, body) {
    const k = p.k;
    if (!Object.keys(PRIVZETO).includes(k)) throw fail(400, 'Neznana nastavitev.');
    if (req.method === 'GET') {
      const r = await one(`SELECT vrednost FROM nastavitve WHERE kljuc=$1`, [k]);
      return { ...PRIVZETO[k], ...(r?.vrednost || {}) };
    }
    if (req.method !== 'PUT') throw fail(405, 'Ni dovoljeno.');
    const clean = {};
    for (const key of Object.keys(PRIVZETO[k])) {
      if (!(key in body)) continue;
      const val = body[key];
      if (key === 'kontakti') clean[key] = (Array.isArray(val) ? val : []).slice(0, 8).map((c) => ({ ime: s(c.ime, 120) || '', vloga: s(c.vloga, 120) || '', telefon: s(c.telefon, 40) || '', email: s(c.email, 160) || '' })).filter((c) => c.ime);
      else if (key === 'aktivno') clean[key] = b(val);
      else if (key === 'do') clean[key] = d(val) || '';
      else clean[key] = s(val, 600) ?? '';
    }
    if (k === 'splosno') {
      for (const e of String(clean.email_obrazci ?? '').split(/[,;\s]+/).filter(Boolean)) if (!isEmail(e)) throw fail(400, 'Neveljaven e-naslov za obrazce: ' + e);
      for (const f of ['facebook', 'instagram', 'linkedin']) if (clean[f] && !/^https:\/\//.test(clean[f])) throw fail(400, `Povezava ${f} mora začeti s https://`);
    }
    if (k === 'obvestilo' && clean.povezava && !/^(https:\/\/|\/)/.test(clean.povezava)) throw fail(400, 'Povezava mora začeti s https:// ali /');
    const cur = await one(`SELECT vrednost FROM nastavitve WHERE kljuc=$1`, [k]);
    const merged = { ...PRIVZETO[k], ...(cur?.vrednost || {}), ...clean };
    await q(`INSERT INTO nastavitve (kljuc, vrednost, posodobljeno) VALUES ($1,$2::jsonb,now()) ON CONFLICT (kljuc) DO UPDATE SET vrednost=EXCLUDED.vrednost, posodobljeno=now()`, [k, JSON.stringify(merged)]);
    await log(u.email, 'nastavitve: ' + k, k === 'obvestilo' ? (merged.aktivno ? 'VKLOP: ' + merged.besedilo : 'izklop') : '');
    return merged;
  },

  async uporabniki(req, u, p, body) {
    const id = n(p.id);
    if (req.method === 'GET') return q(`SELECT id, email, ime, vloga, status, pravice, ustvarjeno, zadnja_prijava, (ms_id IS NOT NULL) AS povezan FROM uporabniki ORDER BY (status='caka') DESC, vloga, email`);
    const valid = (list) => arr(list).filter((x) => x in SEKCIJE && x !== 'uporabniki');
    if (req.method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!isEmail(email)) throw fail(400, 'Vpišite veljaven e-naslov.');
      if (await one(`SELECT 1 FROM uporabniki WHERE email=$1`, [email])) throw fail(400, 'Uporabnik s tem e-naslovom že obstaja.');
      const vloga = body.vloga === 'admin' ? 'admin' : 'urednik';
      const r = await one(`INSERT INTO uporabniki (email, ime, vloga, status, pravice) VALUES ($1,$2,$3,'aktiven',$4) RETURNING *`, [email, s(body.ime, 120) || '', vloga, valid(body.pravice)]);
      await log(u.email, 'uporabnik: dodan', `${email} (${vloga})`);
      return r;
    }
    const t = await one(`SELECT * FROM uporabniki WHERE id=$1`, [id]);
    if (!t) throw fail(404, 'Ni najdeno.');
    const adminsLeft = async () => (await one(`SELECT count(*)::int n FROM uporabniki WHERE vloga='admin' AND status='aktiven' AND id<>$1`, [id])).n;
    if (req.method === 'DELETE') {
      if (t.id === u.id) throw fail(400, 'Sebe ne morete izbrisati.');
      if (t.vloga === 'admin' && !(await adminsLeft())) throw fail(400, 'Ostati mora vsaj en administrator.');
      await q(`DELETE FROM uporabniki WHERE id=$1`, [id]); await log(u.email, 'uporabnik: izbrisan', t.email); return { ok: true };
    }
    const vloga = body.vloga === 'admin' ? 'admin' : body.vloga === 'urednik' ? 'urednik' : t.vloga;
    const status = ['aktiven', 'caka', 'blokiran'].includes(body.status) ? body.status : t.status;
    if (t.id === u.id && (vloga !== 'admin' || status !== 'aktiven')) throw fail(400, 'Sebi ne morete odvzeti administratorskih pravic.');
    if (t.vloga === 'admin' && (vloga !== 'admin' || status !== 'aktiven') && !(await adminsLeft())) throw fail(400, 'Ostati mora vsaj en administrator.');
    if (adminEmails().includes(t.email) && (vloga !== 'admin' || status !== 'aktiven')) throw fail(400, 'Ta uporabnik je glavni administrator (ADMIN_EMAILS) – spremenite ga v nastavitvah Vercel.');
    const r = await one(`UPDATE uporabniki SET vloga=$2, status=$3, pravice=$4, ime=COALESCE($5, ime) WHERE id=$1 RETURNING *`, [id, vloga, status, body.pravice ? valid(body.pravice) : t.pravice, s(body.ime, 120)]);
    await log(u.email, 'uporabnik: pravice', `${t.email}: ${vloga}/${status}/${(r.pravice || []).join(',')}`);
    return r;
  },

  async dnevnik() { return q(`SELECT * FROM dnevnik ORDER BY ustvarjeno DESC LIMIT 200`); },

  async test_posta(req, u) {
    const r = await sendMail({ to: u.email, subject: 'Preizkus e-pošte – CMS GDC Gradnje', html: '<p>E-pošta prek Resend deluje. ✔</p>' });
    if (!r.ok) throw fail(502, 'Pošiljanje ni uspelo: ' + r.napaka);
    return { ok: true, poslano: u.email };
  },
};

const PRAVICA = { povprasevanja: 'povprasevanja', prijave: 'prijave', zaposlitve: 'zaposlitve', reference: 'reference', mnenja: 'mnenja', uporabniki: 'uporabniki', dnevnik: 'uporabniki', test_posta: 'nastavitve' };

export default wrap(async (req, res) => {
  sameOrigin(req);
  const { q: p } = parseUrl(req);
  const r = p.r;
  let sek = PRAVICA[r] || null;
  if (r === 'nastavitve') sek = p.k === 'obvestilo' ? 'obvestilo' : 'nastavitve';
  if (r !== 'pregled' && !sek) throw fail(404, 'Neznan razdelek.');
  if (r === 'nastavitve' && req.method === 'GET' && p.k === 'splosno') sek = null; // podatke podjetja lahko berejo vsi uredniki
  const u = await requireUser(req, sek);
  const body = ['POST', 'PUT'].includes(req.method) ? await readBody(req) : {};
  let out;
  if (r === 'pregled') out = await H.pregled(req, u);
  else if (r === 'povprasevanja' || r === 'prijave') out = await H.inbox(req, u, r, p, body);
  else out = await H[r](req, u, p, body);
  json(res, 200, { ok: true, data: out });
});
