// Izris javnih strani na strežniku (SEO: Google dobi celoten HTML)
import fs from 'node:fs';
import path from 'node:path';
import { esc, rich, plain } from './util.js';
import { STORITVE, IKONE } from './content.js';
import { TIPI, MAX_MB, MAX_DATOTEK } from './files.js';

const V = '20261222';
const root = process.cwd();
let HOME_TPL = null;
const homeTpl = () => HOME_TPL || (HOME_TPL = fs.readFileSync(path.join(root, 'templates', 'home.html'), 'utf8'));

export const imgUrl = (p) => !p ? '' : /^(https?:)?\//.test(p) ? p : '/datoteka/' + p.split('/').map(encodeURIComponent).join('/');
const today = () => new Date().toISOString().slice(0, 10);

function postal(s) { const m = String(s.posta || '').match(/^(\d{4})\s*(.*)$/); return m ? { code: m[1], city: m[2] } : { code: '', city: s.posta || '' }; }

// ---------- strukturirani podatki ----------
export function orgLd(s, base) {
  const p = postal(s.splosno);
  const sameAs = ['facebook', 'instagram', 'linkedin'].map((k) => s.splosno[k]).filter(Boolean);
  return {
    '@context': 'https://schema.org', '@type': 'GeneralContractor', '@id': base + '/#podjetje',
    name: s.splosno.podjetje, url: base + '/', logo: base + '/img/logo-gdc.png', image: base + '/img/og.jpg',
    telephone: s.splosno.telefon, email: s.splosno.email,
    foundingDate: s.splosno.ustanovljeno || undefined,
    address: { '@type': 'PostalAddress', streetAddress: s.splosno.naslov, postalCode: p.code, addressLocality: p.city, addressCountry: 'SI' },
    areaServed: { '@type': 'Country', name: 'Slovenija' },
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '07:00', closes: '15:00' }],
    ...(sameAs.length ? { sameAs } : {}),
    hasOfferCatalog: { '@type': 'OfferCatalog', name: 'Storitve', itemListElement: STORITVE.map((x) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: x.t, url: base + '/storitve/' + x.slug } })) },
  };
}
const crumbsLd = (base, items) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: base + url })),
});

// ---------- ogrodje ----------
const NAV = [['/storitve', 'Storitve'], ['/#pristop', 'Pristop'], ['/storitve/vidni-beton', 'Vidni beton'], ['/reference', 'Reference'], ['/kariera', 'Kariera'], ['/kontakt', 'Kontakt']];

function noticeBar(o) {
  if (!o?.aktivno || !String(o.besedilo || '').trim()) return '';
  if (o.do && o.do < today()) return '';
  const id = Buffer.from(o.besedilo + (o.povezava || '')).toString('base64').slice(0, 16);
  const link = o.povezava ? ` <a href="${esc(o.povezava)}">${esc(o.gumb || 'Več')} →</a>` : '';
  return `<div class="notice" id="notice" data-id="${esc(id)}" role="region" aria-label="Obvestilo"><div class="wrap notice-in"><span class="notice-ic" aria-hidden="true">!</span><p>${esc(o.besedilo)}${link}</p><button type="button" class="notice-x" aria-label="Zapri obvestilo">×</button></div></div>`;
}

export function layout(ctx, { title, desc, path: pth, body, ld = [], noindex = false, home = false, scripts = '', ogType = 'website', ogImage }) {
  const { s, base } = ctx;
  const url = base + (pth || '/');
  const fullTitle = home ? (s.seo.naslov || title) : `${title} | ${s.splosno.podjetje}`;
  const d = desc || s.seo.opis;
  const og = ogImage ? (ogImage.startsWith('http') ? ogImage : base + ogImage) : base + '/img/og.jpg';
  const navHtml = NAV.map(([h, t]) => `<a href="${h}"${pth === h || (h !== '/#pristop' && h !== '/storitve' && pth?.startsWith(h + '/')) || (h === '/storitve' && pth?.startsWith('/storitve') && !pth.startsWith('/storitve/vidni-beton')) ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  const sp = s.splosno;
  const social = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn']].filter(([k]) => sp[k]).map(([k, n]) => `<a href="${esc(sp[k])}" rel="noopener" target="_blank">${n}</a>`).join('');
  const nb = noticeBar(s.obvestilo);
  return `<!DOCTYPE html>
<html lang="sl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(plain(d, 165))}">
<meta name="robots" content="${noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="${ogType}">
<meta property="og:locale" content="sl_SI">
<meta property="og:site_name" content="${esc(sp.podjetje)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(plain(d, 200))}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(og)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#22211f">
<link rel="icon" href="/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800;900&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css?v=${V}">
${ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body class="${home ? 'is-home' : 'is-sub'}${nb ? ' has-notice' : ''}">
<div id="progress"></div><div id="cur"></div><div id="cur2"></div>
<span id="top" style="position:absolute;top:0;left:0"></span>
<a class="skip" href="#vsebina">Preskoči na vsebino</a>
${nb}
<header>
  <div class="wrap bar">
    <a class="brand" href="${home ? '#top' : '/'}" aria-label="${esc(sp.podjetje)} — ${home ? 'na vrh strani' : 'domov'}">
      <span class="logo-plate"><img class="logo" src="/img/logo-gdc.png" width="508" height="296" alt="${esc(sp.podjetje)}"></span>
    </a>
    <nav class="main" id="nav" aria-label="Glavni meni">
      ${navHtml}
      <a class="btn" href="${home ? '#kontakt' : '/kontakt#obrazec'}"><span class="dot"></span>Povpraševanje</a>
    </nav>
    <button class="burger" id="burger" aria-label="Meni" aria-expanded="false" aria-controls="nav"><span></span><span></span><span></span></button>
  </div>
</header>
<main id="vsebina">
${body}
</main>
<footer>
  <div class="wrap">
    <div class="f-top">
      <a class="brand" href="/" aria-label="${esc(sp.podjetje)} — domov"><span class="logo-plate"><img class="logo" src="/img/logo-gdc-belo.png" width="508" height="296" alt="${esc(sp.podjetje)}" loading="lazy"></span></a>
      <nav aria-label="Noga">
        <a href="/storitve">Storitve</a><a href="/storitve/vidni-beton">Vidni beton</a><a href="/reference">Reference</a><a href="/kariera">Kariera</a><a href="/kontakt">Kontakt</a>
      </nav>
    </div>
    <div class="f-mid">
      <div><b>${esc(sp.podjetje)}</b><br>${esc(sp.naslov)}, ${esc(sp.posta)}</div>
      <div><a href="tel:${esc(sp.telefon.replace(/\s/g, ''))}">${esc(sp.telefon)}</a><br><a href="mailto:${esc(sp.email)}">${esc(sp.email)}</a></div>
      <div>${esc(sp.delovni_cas)}${sp.maticna ? '<br>Matična št.: ' + esc(sp.maticna) : ''}${sp.ddv ? '<br>ID za DDV: ' + esc(sp.ddv) : ''}</div>
      ${social ? `<div class="f-soc">${social}</div>` : ''}
    </div>
    <div class="f-bot">
      <span>© ${new Date().getFullYear()} ${esc(sp.podjetje)} · <a href="/zasebnost">Varstvo osebnih podatkov</a></span>
      <span>Natančnost v načrtih, odličnost v izvedbi.</span>
    </div>
  </div>
</footer>
${scripts}
<script src="/assets/site.js?v=${V}" defer></script>
</body>
</html>`;
}

// ---------- gradniki ----------
const pageHero = ({ crumbs, eyebrow, title, lead, extra = '' }) => `
<section class="section page-hero">
  <div class="gridlines"></div><div class="ties"></div>
  <div class="wrap">
    <nav class="crumbs" aria-label="Drobtinice">${crumbs.map(([n, u], i) => i < crumbs.length - 1 ? `<a href="${u}">${esc(n)}</a><span aria-hidden="true">/</span>` : `<span aria-current="page">${esc(n)}</span>`).join('')}</nav>
    ${eyebrow ? `<span class="eyebrow">${esc(eyebrow)}</span>` : ''}
    <h1 class="page-title">${esc(title)}</h1>
    ${lead ? `<p class="page-lead">${esc(lead)}</p>` : ''}
    ${extra}
  </div>
</section>`;

export function refCard(r, i = 0) {
  const sub = [r.lokacija, r.kratko].filter(Boolean).join(' · ');
  const img = r.slika ? `<img class="ref-img" src="${esc(imgUrl(r.slika))}" alt="${esc(r.naslov)}${r.lokacija ? ', ' + esc(r.lokacija) : ''}" loading="lazy" width="1200" height="675">` : '';
  return `<a class="ref reveal" href="/reference/${esc(r.slug)}"${i % 3 ? ` data-delay="${i % 3}"` : ''} data-kat="${esc(r.kategorija || '')}">${img}${r.kategorija ? `<span class="ref-cat">${esc(r.kategorija)}</span>` : ''}<div class="ref-meta"><b>${esc(r.naslov)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div></a>`;
}
const illustrativeNote = (refs) => refs.some((r) => String(r.slika || '').startsWith('/img/ref-')) ? '<p class="ref-note">Nekatere slike so ilustrativne in jih bomo nadomestili s fotografijami izvedenih objektov.</p>' : '';

function contactInfo(s) {
  const sp = s.splosno;
  return `${(sp.kontakti || []).map((k) => `<div class="ci"><span class="who">${esc(k.ime)}<small>${esc(k.vloga)}</small></span><span class="lines">${k.telefon ? `<a href="tel:${esc(k.telefon.replace(/\s/g, ''))}">${esc(k.telefon)}</a>` : ''}${k.telefon && k.email ? '<br>' : ''}${k.email ? `<a href="mailto:${esc(k.email)}">${esc(k.email)}</a>` : ''}</span></div>`).join('')}
<div class="ci"><span class="who">${esc(sp.podjetje)}<small>Sedež</small></span><span class="lines">${esc(sp.naslov)}<br>${esc(sp.posta)}<br><a href="mailto:${esc(sp.email)}">${esc(sp.email)}</a></span></div>
<div class="meta-line"><span>Delovni čas:<br><b>${esc(sp.delovni_cas)}</b></span><span>Sobota & nedelja:<br><b>${esc(sp.vikend)}</b></span><span>Območje:<br><b>${esc(sp.obmocje)}</b></span></div>`;
}

const consent = `<label class="chk"><input type="checkbox" name="soglasje" required><span>Strinjam se z obdelavo osebnih podatkov za odgovor na ta zahtevek (<a href="/zasebnost" target="_blank">več o tem</a>). *</span></label>`;
const hp = `<div class="hp" aria-hidden="true"><label>Spletna stran<input name="web" tabindex="-1" autocomplete="off"></label></div>`;
function dropzone(folder, label, hint) {
  const t = TIPI[folder];
  return `<div class="drop" data-folder="${folder}" data-max="${MAX_MB}" data-maxn="${MAX_DATOTEK}">
  <span class="flab">${esc(label)}</span>
  <label class="drop-area"><input type="file" multiple accept="${t.ext.map((e) => '.' + e).join(',')}"><span class="drop-ic" aria-hidden="true">+</span><span><b>Dodajte datoteke</b> ali jih povlecite sem<small>${esc(hint)} · do ${MAX_MB} MB na datoteko · največ ${MAX_DATOTEK}</small></span></label>
  <ul class="drop-list" aria-live="polite"></ul>
</div>`;
}

export function formPovprasevanje(storitev = '') {
  const opts = STORITVE.map((x) => `<option${x.t === storitev ? ' selected' : ''}>${esc(x.t)}</option>`).join('');
  return `<form class="gform" data-api="povprasevanje" novalidate id="obrazec">
  <div class="rev-row"><div><label for="p_ime">Ime in priimek *</label><input id="p_ime" name="ime" required autocomplete="name"></div>
  <div><label for="p_pod">Podjetje</label><input id="p_pod" name="podjetje" autocomplete="organization"></div></div>
  <div class="rev-row"><div><label for="p_em">E-pošta *</label><input id="p_em" name="email" type="email" required autocomplete="email"></div>
  <div><label for="p_tel">Telefon</label><input id="p_tel" name="telefon" type="tel" autocomplete="tel"></div></div>
  <div class="rev-row"><div><label for="p_st">Storitev</label><select id="p_st" name="storitev"><option value="">Izberite …</option>${opts}<option>Drugo</option></select></div>
  <div><label for="p_lok">Lokacija gradnje</label><input id="p_lok" name="lokacija" placeholder="Kraj ali naslov"></div></div>
  <div><label for="p_sp">O projektu *</label><textarea id="p_sp" name="sporocilo" required placeholder="Vrsta del, obseg, predviden rok …"></textarea></div>
  ${dropzone('povprasevanja', 'Priloge (načrti, popisi, fotografije)', 'JPG, PNG, PDF, Excel')}
  ${hp}${consent}
  <button class="btn" type="submit"><span class="dot"></span>Pošljite povpraševanje</button>
  <p class="fmsg" aria-live="polite"></p>
</form>`;
}

export function formPrijava(job) {
  return `<form class="gform" data-api="prijava" novalidate id="prijava">
  ${job ? `<input type="hidden" name="zaposlitev_id" value="${job.id}">` : ''}
  <div class="rev-row"><div><label for="j_ime">Ime in priimek *</label><input id="j_ime" name="ime" required autocomplete="name"></div>
  <div><label for="j_tel">Telefon *</label><input id="j_tel" name="telefon" type="tel" required autocomplete="tel"></div></div>
  <div><label for="j_em">E-pošta *</label><input id="j_em" name="email" type="email" required autocomplete="email"></div>
  <div><label for="j_sp">Sporočilo</label><textarea id="j_sp" name="sporocilo" placeholder="Na kratko o sebi, izkušnjah in kdaj lahko začnete."></textarea></div>
  ${dropzone('prijave', 'Življenjepis in priloge', 'PDF, Word, JPG, PNG')}
  ${hp}${consent}
  <button class="btn" type="submit"><span class="dot"></span>${job ? 'Pošljite prijavo' : 'Pošljite spontano prijavo'}</button>
  <p class="fmsg" aria-live="polite"></p>
</form>`;
}

const DEMO_MNENJA = [
  [5, 'Gradnja je potekala po dogovorjenem terminskem planu, ves čas smo imeli enega sogovornika in jasne informacije.', 'Stanovanjska hiša'],
  [5, 'Vidni beton je izveden natančno, tako kot je bil narisan v projektu. Gradbišče je bilo vsak dan urejeno.', 'Poslovni objekt'],
  [4, 'Hiter odziv avtodvigala in strokoven upravljavec. Montaža je bila končana v enem dnevu.', 'Najem avtodvigala'],
  [5, 'Projekt in izvedba iz ene roke – brez usklajevanja med različnimi izvajalci. Priporočamo.', 'Industrijska hala'],
];
function mnenjaHtml(list) {
  const demo = !list.length;
  const items = demo ? DEMO_MNENJA.map(([o, b, p]) => ({ ocena: o, besedilo: b, podjetje: p, ime: 'Ime Priimek' })) : list;
  const fig = (m) => `<figure class="rv"><div class="rv-top"><span class="rv-st" aria-label="Ocena ${m.ocena} od 5">${'★'.repeat(m.ocena)}${'☆'.repeat(5 - m.ocena)}</span>${demo ? '<span class="rv-demo">Primer</span>' : ''}</div><blockquote>${esc(m.besedilo)}</blockquote><figcaption><b>${esc(m.ime)}</b>${esc(m.podjetje || '')}</figcaption></figure>`;
  let row = items.map(fig).join('');
  // trak mora biti dovolj dolg za neprekinjeno vrtenje
  const reps = Math.max(1, Math.ceil(4 / items.length));
  row = Array(reps).fill(row).join('');
  return `<div class="rv-marq reveal" aria-label="Mnenja strank"><div class="rv-track">${row}<div class="rv-dup" aria-hidden="true">${row}</div></div></div>
${demo ? '<p class="rv-note">Vzorčna mnenja za predogled postavitve – nadomestijo jih prava mnenja strank.</p>' : ''}
<form id="revf" class="gform reveal" data-api="mnenje" data-delay="1" novalidate>
  <div class="stars" role="radiogroup" aria-label="Ocena">${[1, 2, 3, 4, 5].map((v) => `<button type="button" data-v="${v}" aria-label="${v} od 5">★</button>`).join('')}</div>
  <input type="hidden" name="ocena" value="">
  <div class="rev-row"><div><label for="r_ime">Ime in priimek *</label><input id="r_ime" name="ime" required></div>
  <div><label for="r_proj">Podjetje ali projekt</label><input id="r_proj" name="podjetje"></div></div>
  <div><label for="r_txt">Vaše mnenje *</label><textarea id="r_txt" name="besedilo" required placeholder="Kako je potekalo sodelovanje?"></textarea></div>
  ${hp}
  <div class="rev-row rev-end"><label class="chk"><input type="checkbox" name="soglasje" required><span>Strinjam se z objavo mnenja in imena.</span></label>
  <button class="btn" type="submit"><span class="dot"></span>Oddajte mnenje</button></div>
  <p class="fmsg" aria-live="polite"></p>
</form>`;
}

const ctaBand = (title = 'Imate projekt v kateri koli fazi?', txt = 'Pošljite povpraševanje s priloženimi načrti ali nas pokličite – odgovorimo hitro.') => `
<section class="section section--dark cta-band"><div class="gridlines"></div><div class="wrap cta-in">
  <div><h2 class="section-title">${esc(title)}</h2><p>${esc(txt)}</p></div>
  <a class="btn" href="/kontakt#obrazec"><span class="dot"></span>Pošljite povpraševanje</a>
</div></section>`;

const formScripts = `<script src="/assets/forms.js?v=${V}" defer></script>`;

// ---------- strani ----------
export function pageHome(ctx, { refs, mnenja }) {
  const { s, base } = ctx;
  const sx = STORITVE.map((x, i) => `<li><a href="/storitve/${x.slug}" data-i="${i}"><span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true">${IKONE[x.i]}</svg></span><span class="t">${esc(x.t)}${x.tag ? `<small>${esc(x.tag)}</small>` : ''}</span><span class="ar" aria-hidden="true">→</span><span class="d">${esc(x.d)}</span></a></li>`).join('');
  const refHtml = `<div class="ref-grid">${refs.map(refCard).join('')}</div>
    <div class="ref-foot">${illustrativeNote(refs)}<a class="btn btn--ghost" href="/reference"><span class="dot"></span>Vse reference</a></div>`;
  const kontakt = `<div class="contact"><div class="reveal">${contactInfo(s)}</div><div class="reveal" data-delay="1">${formPovprasevanje()}</div></div>`;
  const body = homeTpl().replace('{{SX_LIST}}', sx).replace('{{REFERENCE}}', refHtml).replace('{{KONTAKT}}', kontakt).replace('{{MNENJA}}', mnenjaHtml(mnenja));
  const svc = `<script>window.GDC_SVC=${JSON.stringify(STORITVE.map(({ slug, t, k, d, p, a, tag }) => ({ slug, t, k, d, p, a, tag }))).replace(/</g, '\\u003c')}</script>`;
  return layout(ctx, {
    title: s.seo.naslov, desc: s.seo.opis, path: '/', body, home: true,
    ld: [orgLd(s, base), { '@context': 'https://schema.org', '@type': 'WebSite', name: s.splosno.podjetje, url: base + '/', inLanguage: 'sl-SI' }],
    scripts: svc + formScripts,
  });
}

export function pageStoritve(ctx) {
  const { base } = ctx;
  const cards = STORITVE.map((x, i) => `<a class="scard reveal" href="/storitve/${x.slug}"${i % 4 ? ` data-delay="${i % 4}"` : ''}>
    <svg class="scard-art" viewBox="0 0 300 200" aria-hidden="true">${x.a}</svg>
    <span class="k">${esc(x.k)}</span><h2>${esc(x.t)}</h2><p>${esc(x.d)}</p><span class="go">Več o storitvi →</span></a>`).join('');
  const body = pageHero({ crumbs: [['Domov', '/'], ['Storitve', '/storitve']], eyebrow: 'Gradbene & strokovne storitve', title: 'Storitve', lead: 'Osem področij, en izvajalec. Vsako fazo – od projektiranja in skeniranja do izvedbe, dvigov in nadzora – vodimo z lastnim strokovnim kadrom.' })
    + `<section class="section sec-tight"><div class="wrap"><div class="scards">${cards}</div></div></section>` + ctaBand();
  return layout(ctx, {
    title: 'Storitve – gradbena dela, vidni beton, projektiranje', path: '/storitve', body,
    desc: 'Gradbena dela, vidni beton, gradbeno projektiranje, lasersko skeniranje, gradbeni nadzor, jeklene konstrukcije, avtodvigalo in vodenje projektov. GDC Gradnje, Žalec.',
    ld: [crumbsLd(base, [['Domov', '/'], ['Storitve', '/storitve']])],
  });
}

export function pageStoritev(ctx, x, refs) {
  const { s, base } = ctx;
  const others = STORITVE.filter((o) => o.slug !== x.slug);
  const body = pageHero({ crumbs: [['Domov', '/'], ['Storitve', '/storitve'], [x.t, '/storitve/' + x.slug]], eyebrow: x.k, title: x.t, lead: x.d })
    + `<section class="section sec-tight"><div class="gridlines"></div><div class="wrap svc-page">
      <div class="prose reveal">${x.body.map((p) => `<p>${esc(p)}</p>`).join('')}
        <h2>Kaj vključuje</h2><ul class="ticks">${x.p.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
        <div class="acts"><a class="btn" href="#obrazec"><span class="dot"></span>Pošljite povpraševanje</a><a class="btn btn--ghost" href="tel:${esc(s.splosno.telefon.replace(/\s/g, ''))}"><span class="dot"></span>${esc(s.splosno.telefon)}</a></div>
      </div>
      <aside class="svc-art reveal" data-delay="1"><svg viewBox="0 0 300 200" aria-hidden="true">${x.a}</svg></aside>
    </div></section>`
    + (refs.length ? `<section class="section section--dark sec-tight"><div class="gridlines"></div><div class="wrap"><div class="svc-head reveal"><div><span class="eyebrow">Reference</span><h2 class="section-title" style="margin-top:.6rem">Izvedeni projekti</h2></div></div><div class="ref-grid">${refs.slice(0, 3).map(refCard).join('')}</div><div class="ref-foot">${illustrativeNote(refs.slice(0, 3))}<a class="btn btn--ghost" href="/reference"><span class="dot"></span>Vse reference</a></div></div></section>` : '')
    + `<section class="section section--dark" id="kontakt" style="background:#1b1a18"><div class="gridlines"></div><div class="wrap">
      <div class="svc-head reveal" style="margin-bottom:2rem"><div><span class="eyebrow">Povpraševanje</span><h2 class="section-title" style="margin-top:.6rem">${esc(x.t)}: pošljite povpraševanje</h2></div></div>
      <div class="contact"><div class="reveal">${contactInfo(s)}</div><div class="reveal" data-delay="1">${formPovprasevanje(x.t)}</div></div></div></section>`
    + `<section class="section sec-tight"><div class="wrap"><span class="eyebrow">Druge storitve</span><ul class="other-svc">${others.map((o) => `<li><a href="/storitve/${o.slug}">${esc(o.t)} <span aria-hidden="true">→</span></a></li>`).join('')}</ul></div></section>`;
  return layout(ctx, {
    title: x.t, desc: x.seo, path: '/storitve/' + x.slug, body, scripts: formScripts,
    ld: [crumbsLd(base, [['Domov', '/'], ['Storitve', '/storitve'], [x.t, '/storitve/' + x.slug]]),
      { '@context': 'https://schema.org', '@type': 'Service', name: x.t, serviceType: x.t, description: x.seo, url: base + '/storitve/' + x.slug, areaServed: { '@type': 'Country', name: 'Slovenija' }, provider: { '@id': base + '/#podjetje', '@type': 'GeneralContractor', name: s.splosno.podjetje } }],
  });
}

export function pageReference(ctx, refs) {
  const { base } = ctx;
  const kats = [...new Set(refs.map((r) => r.kategorija).filter(Boolean))];
  const chips = kats.length > 1 ? `<div class="chips" role="group" aria-label="Filter"><button type="button" class="on" data-f="">Vse</button>${kats.map((k) => `<button type="button" data-f="${esc(k)}">${esc(k)}</button>`).join('')}</div>` : '';
  const body = pageHero({ crumbs: [['Domov', '/'], ['Reference', '/reference']], eyebrow: 'Reference', title: 'Izvedeni projekti', lead: 'Izbor stanovanjskih, poslovnih in industrijskih objektov, ki smo jih zgradili ali projektirali.', extra: chips })
    + `<section class="section section--dark sec-tight"><div class="gridlines"></div><div class="wrap">${refs.length ? `<div class="ref-grid" id="refGrid">${refs.map(refCard).join('')}</div>${illustrativeNote(refs)}` : '<p>Reference bodo kmalu objavljene.</p>'}</div></section>` + ctaBand();
  return layout(ctx, {
    title: 'Reference – izvedeni projekti', path: '/reference', body,
    desc: 'Reference GDC Gradnje: stanovanjski, poslovni in industrijski objekti, ki smo jih zgradili ali projektirali.',
    ld: [crumbsLd(base, [['Domov', '/'], ['Reference', '/reference']])],
  });
}

export function pageReferenca(ctx, r, more) {
  const { base } = ctx;
  const gal = (r.galerija || []).filter(Boolean);
  const meta = [['Kategorija', r.kategorija], ['Lokacija', r.lokacija], ['Leto', r.leto], ['Obseg', r.kratko]].filter(([, v]) => v);
  const body = pageHero({ crumbs: [['Domov', '/'], ['Reference', '/reference'], [r.naslov, '/reference/' + r.slug]], eyebrow: r.kategorija || 'Referenca', title: r.naslov, lead: [r.lokacija, r.kratko].filter(Boolean).join(' · ') })
    + `<section class="section sec-tight"><div class="wrap ref-detail">
      ${r.slika ? `<figure class="ref-hero reveal"><img src="${esc(imgUrl(r.slika))}" alt="${esc(r.naslov)}" width="1600" height="900">${String(r.slika).startsWith('/img/ref-') ? '<figcaption>Ilustrativna slika</figcaption>' : ''}</figure>` : ''}
      <div class="ref-body">
        <dl class="ref-facts reveal">${meta.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        <div class="prose reveal" data-delay="1">${r.opis ? rich(r.opis) : '<p>Podroben opis projekta bo kmalu dodan.</p>'}</div>
      </div>
      ${gal.length ? `<div class="gal">${gal.map((g) => `<a href="${esc(imgUrl(g))}" target="_blank" rel="noopener"><img src="${esc(imgUrl(g))}" alt="${esc(r.naslov)} – fotografija" loading="lazy"></a>`).join('')}</div>` : ''}
    </div></section>`
    + (more.length ? `<section class="section section--dark sec-tight"><div class="gridlines"></div><div class="wrap"><span class="eyebrow">Več referenc</span><div class="ref-grid">${more.map(refCard).join('')}</div></div></section>` : '')
    + ctaBand('Načrtujete podoben projekt?');
  return layout(ctx, {
    title: r.naslov + (r.lokacija ? ', ' + r.lokacija : '') + ' – referenca', path: '/reference/' + r.slug, body, ogImage: r.slika ? imgUrl(r.slika) : undefined,
    desc: r.opis ? plain(r.opis) : `${r.naslov}${r.lokacija ? ', ' + r.lokacija : ''} – ${r.kategorija || 'referenca'} podjetja GDC Gradnje.`,
    ld: [crumbsLd(base, [['Domov', '/'], ['Reference', '/reference'], [r.naslov, '/reference/' + r.slug]])],
  });
}

const fmtDate = (d) => { if (!d) return ''; const x = new Date(d); return isNaN(x) ? '' : x.toLocaleDateString('sl-SI', { day: 'numeric', month: 'numeric', year: 'numeric' }); };
const dateOnly = (d) => { if (!d) return ''; const x = new Date(d); return isNaN(x) ? '' : x.toISOString().slice(0, 10); };

export function pageKariera(ctx, jobs) {
  const { base } = ctx;
  const list = jobs.length ? `<div class="jobs">${jobs.map((j, i) => `<a class="job reveal" href="/kariera/${esc(j.slug)}"${i % 3 ? ` data-delay="${i % 3}"` : ''}>
      <div><h2>${esc(j.naziv)}</h2><p>${esc(j.kratko || plain(j.opis, 140))}</p></div>
      <div class="job-meta">${j.lokacija ? `<span>${esc(j.lokacija)}</span>` : ''}${j.vrsta ? `<span>${esc(j.vrsta)}</span>` : ''}${j.rok ? `<span>Rok: ${fmtDate(j.rok)}</span>` : ''}</div>
      <span class="go">Preberite in se prijavite →</span></a>`).join('')}</div>`
    : `<div class="empty reveal"><b>Trenutno nimamo odprtih razpisov.</b><p>Vedno pa iščemo zanesljive sodelavce. Pošljite nam spontano prijavo spodaj.</p></div>`;
  const body = pageHero({ crumbs: [['Domov', '/'], ['Kariera', '/kariera']], eyebrow: 'Zaposlitve', title: 'Kariera pri GDC', lead: 'Pridružite se ekipi, ki gradi od načrta do ključa – z lastno operativo, sodobno opremo in nenehnim izobraževanjem.' })
    + `<section class="section sec-tight"><div class="gridlines"></div><div class="wrap">${list}</div></section>`
    + `<section class="section section--dark" style="background:#1b1a18"><div class="gridlines"></div><div class="wrap narrow">
      <div class="svc-head reveal" style="margin-bottom:2rem"><div><span class="eyebrow">Spontana prijava</span><h2 class="section-title" style="margin-top:.6rem">Pošljite nam prijavo</h2><p style="margin-top:.8rem">Priložite življenjepis – oglasili se bomo, ko bomo iskali nekoga z vašimi znanji.</p></div></div>
      <div class="reveal">${formPrijava(null)}</div></div></section>`;
  return layout(ctx, {
    title: 'Kariera – zaposlitev v gradbeništvu', path: '/kariera', body, scripts: formScripts,
    desc: 'Odprta delovna mesta pri GDC Gradnje v Žalcu. Pridružite se ekipi gradbincev, projektantov in upravljavcev avtodvigal ali pošljite spontano prijavo.',
    ld: [crumbsLd(base, [['Domov', '/'], ['Kariera', '/kariera']])],
  });
}

const EMPLOYMENT = (v) => /polovi|krajš/i.test(v) ? 'PART_TIME' : /študent/i.test(v) ? 'INTERN' : /dolo[čc]en/i.test(v) && !/nedolo/i.test(v) ? 'TEMPORARY' : /pogodb|honor/i.test(v) ? 'CONTRACTOR' : 'FULL_TIME';

export function pageZaposlitev(ctx, j) {
  const { s, base } = ctx;
  const p = postal(s.splosno);
  const expired = j.rok && dateOnly(j.rok) < today();
  const body = pageHero({ crumbs: [['Domov', '/'], ['Kariera', '/kariera'], [j.naziv, '/kariera/' + j.slug]], eyebrow: 'Zaposlitev', title: j.naziv,
    extra: `<div class="job-meta big">${j.lokacija ? `<span>${esc(j.lokacija)}</span>` : ''}${j.vrsta ? `<span>${esc(j.vrsta)}</span>` : ''}${j.rok ? `<span>Rok za prijavo: ${fmtDate(j.rok)}</span>` : ''}</div>` })
    + `<section class="section sec-tight"><div class="gridlines"></div><div class="wrap job-page">
      <div class="prose reveal">
        ${j.opis ? `<h2>O delovnem mestu</h2>${rich(j.opis)}` : ''}
        ${j.zahteve ? `<h2>Pričakujemo</h2>${rich(j.zahteve)}` : ''}
        ${j.nudimo ? `<h2>Nudimo</h2>${rich(j.nudimo)}` : ''}
      </div>
      <aside class="job-side reveal" data-delay="1"><b>Vprašanja?</b><p>Pokličite nas na <a href="tel:${esc(s.splosno.telefon.replace(/\s/g, ''))}">${esc(s.splosno.telefon)}</a> ali pišite na <a href="mailto:${esc(s.splosno.email)}">${esc(s.splosno.email)}</a>.</p><a class="btn" href="#prijava"><span class="dot"></span>Prijavite se</a></aside>
    </div></section>
    <section class="section section--dark" style="background:#1b1a18"><div class="gridlines"></div><div class="wrap narrow">
      <div class="svc-head reveal" style="margin-bottom:2rem"><div><span class="eyebrow">Prijava</span><h2 class="section-title" style="margin-top:.6rem">${expired ? 'Rok za prijavo je potekel' : 'Prijavite se'}</h2>${expired ? '<p style="margin-top:.8rem">Še vedno nam lahko pošljete spontano prijavo.</p>' : ''}</div></div>
      <div class="reveal">${formPrijava(expired ? null : j)}</div></div></section>`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'JobPosting', title: j.naziv,
    description: (rich(j.opis) + (j.zahteve ? '<p><b>Pričakujemo</b></p>' + rich(j.zahteve) : '') + (j.nudimo ? '<p><b>Nudimo</b></p>' + rich(j.nudimo) : '')) || esc(j.naziv),
    datePosted: dateOnly(j.ustvarjeno), ...(j.rok ? { validThrough: dateOnly(j.rok) + 'T23:59:59+01:00' } : {}),
    employmentType: EMPLOYMENT(j.vrsta || ''),
    hiringOrganization: { '@type': 'Organization', name: s.splosno.podjetje, sameAs: base + '/', logo: base + '/img/logo-gdc.png' },
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', streetAddress: s.splosno.naslov, addressLocality: j.lokacija || p.city, postalCode: p.code, addressCountry: 'SI' } },
    directApply: true, url: base + '/kariera/' + j.slug,
  };
  return layout(ctx, {
    title: j.naziv + ' – zaposlitev', path: '/kariera/' + j.slug, body, scripts: formScripts, noindex: expired,
    desc: j.kratko || plain(j.opis) || `Zaposlitev: ${j.naziv} pri ${s.splosno.podjetje}.`,
    ld: [crumbsLd(base, [['Domov', '/'], ['Kariera', '/kariera'], [j.naziv, '/kariera/' + j.slug]]), ...(expired ? [] : [ld])],
  });
}

export function pageKontakt(ctx) {
  const { s, base } = ctx;
  const sp = s.splosno;
  const maps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${sp.podjetje}, ${sp.naslov}, ${sp.posta}`);
  const body = pageHero({ crumbs: [['Domov', '/'], ['Kontakt', '/kontakt']], eyebrow: 'Kontakt', title: 'Začnimo vaš projekt', lead: 'Pošljite povpraševanje s priloženimi načrti, popisi ali fotografijami – ali nas pokličite. Odgovorimo hitro.' })
    + `<section class="section section--dark" id="kontakt" style="background:#1b1a18"><div class="gridlines"></div><div class="wrap">
      <div class="contact"><div class="reveal">${contactInfo(s)}<p class="map-link"><a class="btn btn--ghost" href="${esc(maps)}" target="_blank" rel="noopener"><span class="dot"></span>Odpri na zemljevidu</a></p></div>
      <div class="reveal" data-delay="1">${formPovprasevanje()}</div></div></div></section>`;
  return layout(ctx, {
    title: 'Kontakt in povpraševanje', path: '/kontakt', body, scripts: formScripts,
    desc: `Kontakt ${sp.podjetje}: ${sp.naslov}, ${sp.posta}, ${sp.telefon}, ${sp.email}. Pošljite povpraševanje s prilogami (načrti, PDF, Excel).`,
    ld: [orgLd(s, base), crumbsLd(base, [['Domov', '/'], ['Kontakt', '/kontakt']])],
  });
}

export function pageZasebnost(ctx) {
  const { s } = ctx; const sp = s.splosno;
  const body = pageHero({ crumbs: [['Domov', '/'], ['Varstvo osebnih podatkov', '/zasebnost']], title: 'Varstvo osebnih podatkov' })
    + `<section class="section sec-tight"><div class="wrap narrow prose">
<h2>Upravljavec</h2><p>${esc(sp.podjetje)}, ${esc(sp.naslov)}, ${esc(sp.posta)}${sp.maticna ? ', matična številka ' + esc(sp.maticna) : ''}. Kontakt: <a href="mailto:${esc(sp.email)}">${esc(sp.email)}</a>, ${esc(sp.telefon)}.</p>
<h2>Katere podatke obdelujemo in zakaj</h2>
<ul><li><b>Povpraševanja</b> – ime, kontaktni podatki, podatki o projektu in priložene datoteke. Uporabimo jih za pripravo odgovora in ponudbe (ukrepi pred sklenitvijo pogodbe).</li>
<li><b>Prijave na delovna mesta</b> – podatki iz prijave in življenjepisa. Uporabimo jih za izbirni postopek.</li>
<li><b>Mnenja strank</b> – ime, podjetje in mnenje. Objavimo jih le z vašim soglasjem in po preverjanju.</li></ul>
<h2>Hramba</h2><p>Povpraševanja hranimo največ dve leti po zadnjem stiku, prijave na delovna mesta do zaključka izbirnega postopka oziroma največ eno leto, če ste privolili v hrambo za prihodnje razpise. Objavljena mnenja hranimo do preklica soglasja.</p>
<h2>Obdelovalci</h2><p>Spletna stran in podatki gostujejo pri ponudnikih Vercel (gostovanje in shramba datotek), Neon (podatkovna baza) in Resend (pošiljanje e-pošte), s katerimi imamo sklenjene ustrezne pogodbe o obdelavi.</p>
<h2>Vaše pravice</h2><p>Kadar koli lahko zahtevate dostop do svojih podatkov, popravek, izbris ali omejitev obdelave ter prekličete soglasje. Pišite nam na <a href="mailto:${esc(sp.email)}">${esc(sp.email)}</a>. Pritožbo lahko vložite pri Informacijskem pooblaščencu RS (ip-rs.si).</p>
<h2>Piškotki</h2><p>Spletna stran ne uporablja piškotkov za oglaševanje ali sledenje. Uporablja le tehnično nujne funkcije (npr. zapomni si, da ste zaprli obvestilo).</p>
</div></section>`;
  return layout(ctx, { title: 'Varstvo osebnih podatkov', path: '/zasebnost', body, desc: `Kako ${sp.podjetje} obdeluje osebne podatke iz povpraševanj, prijav na delovna mesta in mnenj.` });
}

export function page404(ctx) {
  const body = pageHero({ crumbs: [['Domov', '/'], ['Stran ne obstaja', '/']], eyebrow: 'Napaka 404', title: 'Strani ni mogoče najti', lead: 'Morda je bila premaknjena ali odstranjena.',
    extra: `<div class="acts" style="margin-top:2rem"><a class="btn" href="/"><span class="dot"></span>Na začetno stran</a><a class="btn btn--ghost" href="/kontakt"><span class="dot"></span>Kontakt</a></div>` });
  return layout(ctx, { title: 'Stran ne obstaja', path: '/404', body, noindex: true });
}

export function sitemap(base, { refs, jobs }) {
  const u = (loc, lastmod, pr) => `<url><loc>${esc(base + loc)}</loc>${lastmod ? `<lastmod>${dateOnly(lastmod)}</lastmod>` : ''}${pr ? `<priority>${pr}</priority>` : ''}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[u('/', null, '1.0'), u('/storitve', null, '0.9'), ...STORITVE.map((x) => u('/storitve/' + x.slug, null, '0.8')),
  u('/reference', null, '0.8'), ...refs.map((r) => u('/reference/' + r.slug, r.posodobljeno, '0.6')),
  u('/kariera', null, '0.7'), ...jobs.map((j) => u('/kariera/' + j.slug, j.posodobljeno, '0.6')),
  u('/kontakt', null, '0.8'), u('/zasebnost', null, '0.2')].join('\n')}
</urlset>`;
}
