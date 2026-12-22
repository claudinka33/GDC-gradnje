// Vse javne strani, sitemap.xml in robots.txt
import { q, settings, dbConfigured, REF_FALLBACK } from '../lib/db.js';
import { parseUrl, send, canonicalBase } from '../lib/util.js';
import { STORITVE } from '../lib/content.js';
import * as R from '../lib/render.js';

const CACHE = 'public, max-age=0, s-maxage=60, stale-while-revalidate=600';

async function safe(fn, fallback) {
  if (!dbConfigured()) return fallback;
  try { return await fn(); } catch (e) { console.error('page db', e.message); return fallback; }
}
const refsAll = () => safe(() => q(`SELECT * FROM reference WHERE objavljeno ORDER BY vrstni_red, id`), REF_FALLBACK);
const jobsAll = () => safe(() => q(`SELECT * FROM zaposlitve WHERE aktivno AND (rok IS NULL OR rok >= CURRENT_DATE) ORDER BY vrstni_red, ustvarjeno DESC`), []);

export default async function handler(req, res) {
  const { q: query } = parseUrl(req);
  let p = '/' + String(query.p || '').replace(/^\/+/, '');
  p = p.replace(/\/+$/, '') || '/';
  const base = canonicalBase(req);
  try {
    if (p === '/robots.txt') {
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      // predogledne domene (*.vercel.app) ne indeksiramo, ko je nastavljena prava domena
      const block = process.env.CANONICAL_URL && !process.env.CANONICAL_URL.includes(host);
      return send(res, 200, block ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /auth/\nDisallow: /datoteka/povprasevanja/\nDisallow: /datoteka/prijave/\n\nSitemap: ${base}/sitemap.xml\n`,
        { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': CACHE });
    }
    const s = await settings();
    const ctx = { s, base, req };
    if (p === '/sitemap.xml') {
      const [refs, jobs] = await Promise.all([refsAll(), jobsAll()]);
      return send(res, 200, R.sitemap(base, { refs, jobs }), { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE });
    }
    let html = null;
    const seg = p.split('/').filter(Boolean);
    if (p === '/') {
      const [refs, mnenja] = await Promise.all([
        safe(() => q(`SELECT * FROM reference WHERE objavljeno AND izpostavljeno ORDER BY vrstni_red, id LIMIT 6`), REF_FALLBACK),
        safe(() => q(`SELECT ime, podjetje, ocena, besedilo FROM mnenja WHERE status='objavljeno' ORDER BY vrstni_red, ustvarjeno DESC LIMIT 12`), []),
      ]);
      html = R.pageHome(ctx, { refs, mnenja });
    } else if (seg[0] === 'storitve' && seg.length === 1) html = R.pageStoritve(ctx);
    else if (seg[0] === 'storitve' && seg.length === 2) {
      const x = STORITVE.find((o) => o.slug === seg[1]);
      if (x) html = R.pageStoritev(ctx, x, await refsAll());
    } else if (seg[0] === 'reference' && seg.length === 1) html = R.pageReference(ctx, await refsAll());
    else if (seg[0] === 'reference' && seg.length === 2) {
      const all = await refsAll();
      const r = all.find((o) => o.slug === seg[1]);
      if (r) html = R.pageReferenca(ctx, r, all.filter((o) => o.slug !== r.slug).slice(0, 3));
    } else if (seg[0] === 'kariera' && seg.length === 1) html = R.pageKariera(ctx, await jobsAll());
    else if (seg[0] === 'kariera' && seg.length === 2) {
      const j = await safe(async () => (await q(`SELECT * FROM zaposlitve WHERE slug=$1 AND aktivno`, [seg[1]]))[0], null);
      if (j) html = R.pageZaposlitev(ctx, j);
    } else if (p === '/kontakt') html = R.pageKontakt(ctx);
    else if (p === '/zasebnost') html = R.pageZasebnost(ctx);
    // stari naslovi s strani Wix in sidra
    else if (['/o-nas', '/about', '/storitve-1', '/services'].includes(p)) { res.statusCode = 301; res.setHeader('Location', p === '/o-nas' || p === '/about' ? '/#onas' : '/storitve'); return res.end(); }

    if (!html) return send(res, 404, R.page404(ctx), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, s-maxage=60' });
    return send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': CACHE });
  } catch (e) {
    console.error(e);
    return send(res, 500, '<!DOCTYPE html><meta charset="utf-8"><title>Napaka</title><p style="font-family:sans-serif;padding:2rem">Stran se trenutno ne more naložiti. Poskusite čez nekaj trenutkov.</p>', { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  }
}
