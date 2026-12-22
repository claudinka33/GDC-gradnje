// Baza: Neon Postgres (DATABASE_URL). Shema se ustvari in posodobi sama ob prvem zahtevku.
import { neon } from '@neondatabase/serverless';

let runner = null;
export function setTestDb(fn) { runner = fn; ready = null; }

function getRunner() {
  if (runner) return runner;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw Object.assign(new Error('Baza ni povezana (manjka DATABASE_URL).'), { status: 503, code: 'NO_DB' });
  const sql = neon(url);
  runner = async (text, params) => sql.query(text, params);
  return runner;
}
export const dbConfigured = () => !!(runner || process.env.DATABASE_URL || process.env.POSTGRES_URL);

let ready = null;
export async function q(text, params = []) {
  if (!ready) ready = migrate().catch((e) => { ready = null; throw e; });
  await ready;
  return getRunner()(text, params);
}
export const one = async (text, params) => (await q(text, params))[0] || null;
const raw = (text, params = []) => getRunner()(text, params);

const SCHEMA = [
`CREATE TABLE IF NOT EXISTS nastavitve (kljuc text PRIMARY KEY, vrednost jsonb NOT NULL DEFAULT '{}'::jsonb, posodobljeno timestamptz NOT NULL DEFAULT now())`,
`CREATE TABLE IF NOT EXISTS uporabniki (
  id serial PRIMARY KEY, email text UNIQUE NOT NULL, ime text, ms_id text,
  vloga text NOT NULL DEFAULT 'urednik', status text NOT NULL DEFAULT 'caka',
  pravice text[] NOT NULL DEFAULT '{}', ustvarjeno timestamptz NOT NULL DEFAULT now(), zadnja_prijava timestamptz)`,
`CREATE TABLE IF NOT EXISTS reference (
  id serial PRIMARY KEY, slug text UNIQUE NOT NULL, naslov text NOT NULL, kategorija text, lokacija text, leto text,
  kratko text, opis text, slika text, galerija jsonb NOT NULL DEFAULT '[]'::jsonb,
  objavljeno boolean NOT NULL DEFAULT true, izpostavljeno boolean NOT NULL DEFAULT true, vrstni_red int NOT NULL DEFAULT 0,
  ustvarjeno timestamptz NOT NULL DEFAULT now(), posodobljeno timestamptz NOT NULL DEFAULT now())`,
`CREATE TABLE IF NOT EXISTS zaposlitve (
  id serial PRIMARY KEY, slug text UNIQUE NOT NULL, naziv text NOT NULL, lokacija text, vrsta text, kratko text,
  opis text, zahteve text, nudimo text, rok date, aktivno boolean NOT NULL DEFAULT true, vrstni_red int NOT NULL DEFAULT 0,
  ustvarjeno timestamptz NOT NULL DEFAULT now(), posodobljeno timestamptz NOT NULL DEFAULT now())`,
`CREATE TABLE IF NOT EXISTS povprasevanja (
  id serial PRIMARY KEY, ime text NOT NULL, email text NOT NULL, telefon text, podjetje text, storitev text, lokacija text,
  sporocilo text NOT NULL, priloge jsonb NOT NULL DEFAULT '[]'::jsonb, status text NOT NULL DEFAULT 'novo', opomba text,
  ip text, posta jsonb, ustvarjeno timestamptz NOT NULL DEFAULT now())`,
`CREATE TABLE IF NOT EXISTS prijave (
  id serial PRIMARY KEY, zaposlitev_id int REFERENCES zaposlitve(id) ON DELETE SET NULL, zaposlitev text,
  ime text NOT NULL, email text NOT NULL, telefon text, sporocilo text, priloge jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'novo', opomba text, ip text, posta jsonb, ustvarjeno timestamptz NOT NULL DEFAULT now())`,
`CREATE TABLE IF NOT EXISTS mnenja (
  id serial PRIMARY KEY, ime text NOT NULL, podjetje text, ocena int NOT NULL DEFAULT 5, besedilo text NOT NULL,
  status text NOT NULL DEFAULT 'caka', vrstni_red int NOT NULL DEFAULT 0, ip text, ustvarjeno timestamptz NOT NULL DEFAULT now())`,
`CREATE TABLE IF NOT EXISTS dnevnik (id serial PRIMARY KEY, kdo text, akcija text NOT NULL, podrobnosti text, ustvarjeno timestamptz NOT NULL DEFAULT now())`,
`CREATE INDEX IF NOT EXISTS povp_ust ON povprasevanja (ustvarjeno DESC)`,
`CREATE INDEX IF NOT EXISTS prij_ust ON prijave (ustvarjeno DESC)`,
`CREATE INDEX IF NOT EXISTS povp_ip ON povprasevanja (ip, ustvarjeno)`,
];

export const PRIVZETO = {
  splosno: {
    podjetje: 'GDC Gradnje d.o.o.',
    naslov: 'Aškerčeva 8', posta: '3310 Žalec', drzava: 'Slovenija',
    email: 'info@gdc.si', telefon: '+386 70 610 610',
    email_obrazci: 'info@gdc.si',
    delovni_cas: 'Pon–Pet 7.00–15.00', vikend: 'Zaprto', obmocje: 'Vsa Slovenija',
    kontakti: [
      { ime: 'Jernej Cokan', vloga: 'Direktor', telefon: '+386 70 610 610', email: 'jernej.cokan@gdc.si' },
      { ime: 'David Dobrotinšek', vloga: 'Prokurist', telefon: '+386 51 425 854', email: 'david.dobrotinsek@gdc.si' },
    ],
    facebook: '', instagram: '', linkedin: '',
    maticna: '', ddv: '', ustanovljeno: '2022',
  },
  obvestilo: { aktivno: false, besedilo: '', povezava: '', gumb: '', do: '' },
  seo: {
    naslov: 'GDC Gradnje d.o.o. — Gradbena dela, vidni beton, projektiranje | Žalec',
    opis: 'Gradbeno podjetje iz Žalca. Vse faze pod eno streho: projektiranje, lasersko skeniranje, gradbena dela, vidni beton, jeklene konstrukcije, avtodvigalo in nadzor.',
  },
};

const REF_SEED = [
  ['aplast-zalec', 'APLAST', 'Poslovni objekt', 'Žalec', 'poslovna stavba', '/img/ref-aplast.webp'],
  ['vecstanovanjski-objekt-tepanje', 'Večstanovanjski objekt Tepanje', 'Stanovanjski objekt', 'Tepanje', 'novogradnja', '/img/ref-tepanje.webp'],
  ['cinkarna-objekt-co2', 'Cinkarna', 'Industrija', '', 'objekt za proizvodnjo CO₂', '/img/ref-cinkarna.webp'],
  ['petrol-zalec', 'Petrol Žalec', 'Poslovni objekt', 'Žalec', 'bencinski servis', '/img/ref-petrol.webp'],
  ['dvojcka-polzela', 'Dvojčka Polzela', 'Stanovanjski objekt', 'Polzela', '4 stanovanjske enote', '/img/ref-polzela.webp'],
  ['hala-glusic', 'Hala Glušič', 'Industrija', '', 'skladiščni objekt', '/img/ref-glusic.webp'],
];

export const REF_FALLBACK = REF_SEED.map(([slug, naslov, kategorija, lokacija, kratko, slika], i) => ({ id: i + 1, slug, naslov, kategorija, lokacija, kratko, slika, galerija: [], opis: '', vrstni_red: i }));

async function migrate() {
  for (const s of SCHEMA) await raw(s);
  for (const [k, v] of Object.entries(PRIVZETO)) {
    await raw(`INSERT INTO nastavitve (kljuc, vrednost) VALUES ($1, $2::jsonb) ON CONFLICT (kljuc) DO NOTHING`, [k, JSON.stringify(v)]);
  }
  const seeded = await raw(`SELECT vrednost FROM nastavitve WHERE kljuc='_seed'`);
  if (!seeded.length) {
    let i = 0;
    for (const [slug, naslov, kat, lok, kratko, slika] of REF_SEED) {
      await raw(`INSERT INTO reference (slug, naslov, kategorija, lokacija, kratko, slika, vrstni_red) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (slug) DO NOTHING`,
        [slug, naslov, kat, lok, kratko, slika, i++]);
    }
    await raw(`INSERT INTO nastavitve (kljuc, vrednost) VALUES ('_seed', '{"v":1}'::jsonb) ON CONFLICT DO NOTHING`);
  }
}

// Nastavitve z varnim privzetkom (stran deluje tudi, ko baza še ni povezana)
export async function settings() {
  const out = JSON.parse(JSON.stringify(PRIVZETO));
  if (!dbConfigured()) return out;
  try {
    const rows = await q(`SELECT kljuc, vrednost FROM nastavitve WHERE kljuc = ANY($1)`, [Object.keys(PRIVZETO)]);
    for (const r of rows) out[r.kljuc] = { ...out[r.kljuc], ...(typeof r.vrednost === 'string' ? JSON.parse(r.vrednost) : r.vrednost) };
  } catch (e) { console.error('nastavitve', e.message); }
  return out;
}

export async function log(kdo, akcija, podrobnosti = '') {
  try { await q(`INSERT INTO dnevnik (kdo, akcija, podrobnosti) VALUES ($1,$2,$3)`, [kdo, akcija, String(podrobnosti).slice(0, 500)]); } catch {}
}
