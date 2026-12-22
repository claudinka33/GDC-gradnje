// Obrazci: priloge (neposredno v zasebno shrambo), oddaja na strežnik, sporočila
(function () {
  const T0 = Date.now();
  let upLoader = null;
  const loadUpload = () => upLoader || (upLoader = new Promise((ok, no) => {
    if (window.GDCUpload) return ok(window.GDCUpload);
    const s = document.createElement('script'); s.src = '/assets/upload.js?v=20261222';
    s.onload = () => ok(window.GDCUpload); s.onerror = () => no(new Error('Nalaganje ni uspelo.'));
    document.head.appendChild(s);
  }));
  const fmt = (b) => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const safe = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').slice(-80);

  document.querySelectorAll('form.gform').forEach((f) => {
    const msg = f.querySelector('.fmsg');
    const say = (t, ok) => { msg.textContent = t; msg.className = 'fmsg' + (ok ? ' ok' : t ? ' err' : ''); };
    const btn = f.querySelector('button[type=submit]');
    const btnHtml = btn.innerHTML;

    // zvezdice (mnenja)
    const stars = [...f.querySelectorAll('.stars button')];
    if (stars.length) {
      const hid = f.querySelector('input[name=ocena]'); let v = 0;
      const paint = (n) => stars.forEach((b) => b.classList.toggle('on', +b.dataset.v <= n));
      stars.forEach((b) => {
        b.addEventListener('click', () => { v = +b.dataset.v; hid.value = v; paint(v); stars.forEach((x) => x.setAttribute('aria-checked', x === b)); });
        b.addEventListener('mouseenter', () => paint(+b.dataset.v)); b.addEventListener('mouseleave', () => paint(v));
      });
    }

    // priloge
    const dz = f.querySelector('.drop'); const files = [];
    if (dz) {
      const inp = dz.querySelector('input[type=file]'), list = dz.querySelector('.drop-list'), area = dz.querySelector('.drop-area');
      const allowed = inp.accept.split(',').map((x) => x.trim().slice(1));
      const maxB = +dz.dataset.max * 1048576, maxN = +dz.dataset.maxn;
      const draw = () => {
        list.innerHTML = files.map((x, i) => `<li data-i="${i}"><span class="fn">${x.file.name.replace(/</g, '&lt;')}</span><span class="fs">${fmt(x.file.size)}</span><span class="pr"><i style="width:${x.p || 0}%"></i></span>${x.done ? '<span class="ok">✓</span>' : `<button type="button" aria-label="Odstrani ${x.file.name.replace(/"/g, '')}">×</button>`}</li>`).join('');
      };
      const add = (fl) => {
        say('');
        for (const file of fl) {
          const ext = file.name.split('.').pop().toLowerCase();
          if (!allowed.includes(ext)) { say(`»${file.name}« ni dovoljena vrsta datoteke (dovoljeno: ${allowed.join(', ')}).`); continue; }
          if (file.size > maxB) { say(`»${file.name}« je večja od ${dz.dataset.max} MB.`); continue; }
          if (files.length >= maxN) { say(`Največ ${maxN} prilog.`); break; }
          if (files.some((x) => x.file.name === file.name && x.file.size === file.size)) continue;
          files.push({ file, p: 0 });
        }
        draw(); inp.value = '';
        if (files.length) loadUpload().catch(() => {});
      };
      inp.addEventListener('change', () => add(inp.files));
      list.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; files.splice(+b.parentElement.dataset.i, 1); draw(); });
      ['dragenter', 'dragover'].forEach((ev) => area.addEventListener(ev, (e) => { e.preventDefault(); area.classList.add('over'); }));
      ['dragleave', 'drop'].forEach((ev) => area.addEventListener(ev, (e) => { e.preventDefault(); area.classList.remove('over'); }));
      area.addEventListener('drop', (e) => add(e.dataTransfer.files));
      f._draw = draw;
    }

    f.addEventListener('submit', async (e) => {
      e.preventDefault(); say('');
      const fd = new FormData(f); const data = {};
      fd.forEach((v, k) => { if (typeof v === 'string') data[k] = v; });
      data.soglasje = !!f.querySelector('input[name=soglasje]')?.checked;
      data.t = Date.now() - T0;
      // preverjanje
      for (const el of f.querySelectorAll('[required]')) {
        const bad = el.type === 'checkbox' ? !el.checked : !String(el.value).trim() || (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(el.value.trim()));
        el.setAttribute('aria-invalid', bad ? 'true' : 'false');
        if (bad) { el.focus(); return say(el.type === 'checkbox' ? 'Potrdite soglasje.' : el.type === 'email' ? 'Vpišite veljaven e-naslov.' : 'Izpolnite obvezna polja (*).'); }
      }
      if (f.dataset.api === 'mnenje' && !data.ocena) return say('Izberite oceno z zvezdicami.');
      btn.disabled = true; f.classList.add('busy');
      try {
        if (files.length) {
          btn.innerHTML = '<span class="dot"></span>Nalagam priloge …';
          const upload = await loadUpload();
          data.priloge = [];
          for (const x of files) {
            if (!x.done) {
              const r = await upload(`${dz.dataset.folder}/${Date.now().toString(36)}-${safe(x.file.name)}`, x.file, {
                access: 'private', handleUploadUrl: '/api/form?a=upload', multipart: x.file.size > 8 * 1048576,
                onUploadProgress: (ev) => { x.p = ev.percentage; f._draw(); },
              });
              x.done = r.pathname; x.p = 100; f._draw();
            }
            data.priloge.push({ pathname: x.done, ime: x.file.name });
          }
        }
        btn.innerHTML = '<span class="dot"></span>Pošiljam …';
        const r = await fetch('/api/form?a=' + f.dataset.api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) throw new Error(j.napaka || 'Pošiljanje ni uspelo. Poskusite znova ali nas pokličite.');
        const done = {
          povprasevanje: ['Hvala, povpraševanje je oddano.', 'Na vaš e-naslov smo poslali potrditev s povzetkom. Oglasili se bomo v najkrajšem možnem času.'],
          prijava: ['Hvala, prijava je oddana.', 'Na vaš e-naslov smo poslali potrditev. Vse prijave skrbno pregledamo.'],
          mnenje: ['Hvala za vaše mnenje!', 'Objavili ga bomo po pregledu.'],
        }[f.dataset.api];
        f.innerHTML = `<div class="fdone" tabindex="-1"><span class="fdone-ic" aria-hidden="true">✓</span><b>${done[0]}</b><p>${done[1]}</p></div>`;
        f.querySelector('.fdone').focus();
      } catch (err) {
        say(err.message && !/fetch|network/i.test(err.message) ? err.message : 'Povezava ni uspela. Preverite internet in poskusite znova.');
        btn.disabled = false; btn.innerHTML = btnHtml; f.classList.remove('busy');
      }
    });
  });
})();
