// E-pošta prek Resend (RESEND_API_KEY). Pošiljatelj: MAIL_FROM (domena mora biti potrjena v Resend).
import { esc } from './util.js';
import { readBuffer } from './files.js';

export const mailConfigured = () => !!process.env.RESEND_API_KEY;
const FROM = () => process.env.MAIL_FROM || 'GDC Gradnje <splet@gdc-gradnje.si>';

let testOutbox = null;
export function setTestOutbox(arr) { testOutbox = arr; }

export async function sendMail({ to, subject, html, text, replyTo, attachments }) {
  const msg = { from: FROM(), to: Array.isArray(to) ? to : [to], subject, html, text };
  if (replyTo) msg.reply_to = replyTo;
  if (attachments?.length) msg.attachments = attachments;
  if (testOutbox) { testOutbox.push(msg); return { ok: true, id: 'test' }; }
  if (!mailConfigured()) return { ok: false, napaka: 'RESEND_API_KEY ni nastavljen' };
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(msg),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { console.error('Resend', r.status, j); return { ok: false, napaka: j.message || ('HTTP ' + r.status) }; }
    return { ok: true, id: j.id };
  } catch (e) { console.error('Resend', e); return { ok: false, napaka: e.message }; }
}

// Priloge priložimo e-pošti, če skupaj ne presegajo ~15 MB; sicer so dostopne v CMS
export async function attachFiles(list) {
  let total = 0; const out = [];
  for (const a of list || []) {
    if (total + (a.velikost || 0) > 15 * 1024 * 1024) return { attachments: out, vse: false };
    const buf = await readBuffer(a.pathname).catch(() => null);
    if (!buf) return { attachments: out, vse: false };
    total += buf.length;
    out.push({ filename: a.ime, content: buf.toString('base64') });
  }
  return { attachments: out, vse: true };
}

// ---------- predloge ----------
const shell = (title, inner, s) => `<!DOCTYPE html><html lang="sl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head>
<body style="margin:0;background:#e9e6df;font-family:Arial,Helvetica,sans-serif;color:#22211f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e9e6df;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-top:6px solid #f2a900">
<tr><td style="background:#22211f;padding:22px 28px;color:#f4f2ec;font-weight:900;font-size:20px;letter-spacing:.04em;text-transform:uppercase">GDC <span style="color:#f2a900">Gradnje</span></td></tr>
<tr><td style="padding:28px 28px 8px;font-size:15px;line-height:1.6">${inner}</td></tr>
<tr><td style="padding:18px 28px 26px;font-size:12px;color:#6c6d6f;border-top:1px solid #e2dfd8">${esc(s.podjetje)} · ${esc(s.naslov)}, ${esc(s.posta)} · ${esc(s.telefon)} · ${esc(s.email)}</td></tr>
</table></td></tr></table></body></html>`;

const row = (k, v) => v ? `<tr><td style="padding:6px 12px 6px 0;color:#6c6d6f;font-size:13px;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;font-size:14px">${esc(v).replace(/\n/g, '<br>')}</td></tr>` : '';
const table = (rows) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:12px 0 18px;width:100%">${rows}</table>`;
const btn = (href, label) => `<p style="margin:22px 0"><a href="${esc(href)}" style="background:#f2a900;color:#22211f;padding:12px 20px;font-weight:700;text-decoration:none;display:inline-block">${esc(label)}</a></p>`;
const files = (list, base) => list?.length ? `<p style="margin:0 0 6px;font-weight:700">Priloge (${list.length})</p><ul style="margin:0 0 16px;padding-left:18px">${list.map((a) => `<li>${esc(a.ime)}${base ? '' : ''}</li>`).join('')}</ul>` : '';

export function tplPovprasevanjePodjetje(p, s, adminUrl, prilozeno) {
  const inner = `<h1 style="font-size:20px;margin:0 0 6px">Novo povpraševanje</h1><p style="margin:0;color:#6c6d6f">Oddano prek spletne strani</p>
${table(row('Ime', p.ime) + row('E-pošta', p.email) + row('Telefon', p.telefon) + row('Podjetje', p.podjetje) + row('Storitev', p.storitev) + row('Lokacija', p.lokacija) + row('Sporočilo', p.sporocilo))}
${files(p.priloge)}${p.priloge?.length && !prilozeno ? '<p style="color:#a35c00">Priloge so prevelike za e-pošto – odprite jih v CMS.</p>' : ''}
${btn(adminUrl, 'Odpri v CMS')}<p style="font-size:13px;color:#6c6d6f">Na to sporočilo lahko odgovorite neposredno – odgovor gre stranki.</p>`;
  return { subject: `Povpraševanje: ${p.ime}${p.storitev ? ' – ' + p.storitev : ''}`, html: shell('Novo povpraševanje', inner, s) };
}

export function tplPovprasevanjeStranka(p, s) {
  const inner = `<h1 style="font-size:20px;margin:0 0 12px">Hvala za vaše povpraševanje</h1>
<p>Spoštovani ${esc(p.ime)},</p><p>prejeli smo vaše povpraševanje. Pregledali ga bomo in se vam oglasili v najkrajšem možnem času, praviloma v enem do dveh delovnih dneh.</p>
<p style="margin-top:18px;font-weight:700">Povzetek</p>
${table(row('Storitev', p.storitev) + row('Lokacija', p.lokacija) + row('Sporočilo', p.sporocilo) + row('Priloge', (p.priloge || []).map((a) => a.ime).join(', ')))}
<p>Če želite kaj dodati, preprosto odgovorite na to sporočilo ali nas pokličite na ${esc(s.telefon)}.</p><p>Lep pozdrav,<br><b>${esc(s.podjetje)}</b></p>`;
  return { subject: 'Prejeli smo vaše povpraševanje – GDC Gradnje', html: shell('Hvala za povpraševanje', inner, s) };
}

export function tplPrijavaPodjetje(p, s, adminUrl, prilozeno) {
  const inner = `<h1 style="font-size:20px;margin:0 0 6px">Nova prijava na delovno mesto</h1><p style="margin:0;color:#6c6d6f">${esc(p.zaposlitev || 'Spontana prijava')}</p>
${table(row('Ime', p.ime) + row('E-pošta', p.email) + row('Telefon', p.telefon) + row('Sporočilo', p.sporocilo))}
${files(p.priloge)}${p.priloge?.length && !prilozeno ? '<p style="color:#a35c00">Priloge so prevelike za e-pošto – odprite jih v CMS.</p>' : ''}
${btn(adminUrl, 'Odpri v CMS')}`;
  return { subject: `Prijava: ${p.zaposlitev || 'spontana prijava'} – ${p.ime}`, html: shell('Nova prijava', inner, s) };
}

export function tplPrijavaKandidat(p, s) {
  const inner = `<h1 style="font-size:20px;margin:0 0 12px">Hvala za vašo prijavo</h1>
<p>Spoštovani ${esc(p.ime)},</p><p>prejeli smo vašo prijavo${p.zaposlitev ? ' na delovno mesto <b>' + esc(p.zaposlitev) + '</b>' : ''}. Vse prijave skrbno pregledamo; kandidate, ki ustrezajo zahtevam, povabimo na razgovor.</p>
<p>Lep pozdrav,<br><b>${esc(s.podjetje)}</b></p>`;
  return { subject: 'Prejeli smo vašo prijavo – GDC Gradnje', html: shell('Hvala za prijavo', inner, s) };
}

export function tplMnenje(m, s, adminUrl) {
  const inner = `<h1 style="font-size:20px;margin:0 0 6px">Novo mnenje čaka na objavo</h1>
${table(row('Ocena', '★'.repeat(m.ocena) + '☆'.repeat(5 - m.ocena)) + row('Ime', m.ime) + row('Podjetje / projekt', m.podjetje) + row('Mnenje', m.besedilo))}${btn(adminUrl, 'Preglej in objavi')}`;
  return { subject: `Novo mnenje: ${m.ime} (${m.ocena}/5)`, html: shell('Novo mnenje', inner, s) };
}

export function tplNovUporabnik(u, s, adminUrl) {
  const inner = `<h1 style="font-size:20px;margin:0 0 6px">Nov uporabnik čaka na odobritev</h1>
${table(row('Ime', u.ime) + row('E-pošta', u.email))}<p>Prijavil se je v CMS z Microsoft računom. Dostop mu dodelite v razdelku Uporabniki.</p>${btn(adminUrl, 'Odpri uporabnike')}`;
  return { subject: `CMS: ${u.email} čaka na odobritev`, html: shell('Nov uporabnik', inner, s) };
}
