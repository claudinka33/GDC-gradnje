// obvestilo na vrhu
{const n=document.getElementById('notice');if(n){let off=false;try{off=localStorage.getItem('gdc_nb')===n.dataset.id}catch(e){}
 const set=()=>document.documentElement.style.setProperty('--nb',n.offsetHeight+'px');
 if(off){n.remove();document.body.classList.remove('has-notice')}else{set();addEventListener('resize',set);
  n.querySelector('.notice-x').addEventListener('click',()=>{try{localStorage.setItem('gdc_nb',n.dataset.id)}catch(e){}n.remove();document.body.classList.remove('has-notice');document.documentElement.style.setProperty('--nb','0px')})}}}

// hero load
{const h=document.getElementById('hero');if(h){addEventListener('load',()=>h.classList.add('in'));setTimeout(()=>h.classList.add('in'),120)}}

// glava ob scrollu
const header=document.querySelector('header');
addEventListener('scroll',()=>header.classList.toggle('scrolled',scrollY>20),{passive:true});

// mobilni meni
const burger=document.getElementById('burger'), nav=document.getElementById('nav');
burger.addEventListener('click',()=>{
  const open=nav.classList.toggle('open');
  burger.classList.toggle('open',open);
  burger.setAttribute('aria-expanded',open);
});
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{
  nav.classList.remove('open');burger.classList.remove('open');burger.setAttribute('aria-expanded',false);
}));

// ---------- storitve (domača stran) ----------
{
const D=window.GDC_SVC,L=document.getElementById('sxList'),art=document.getElementById('sxArt'),txt=document.getElementById('sxTxt');
if(D&&L&&art&&txt){
let cur=-1;
const show=i=>{if(i===cur)return;cur=i;const x=D[i];
  L.querySelectorAll('a').forEach((a,j)=>a.classList.toggle('on',j===i));
  art.innerHTML=`<svg viewBox="0 0 300 200" aria-hidden="true">${x.a}</svg>`;
  art.querySelectorAll('svg *').forEach((el,j)=>{el.setAttribute('pathLength','1');el.style.animationDelay=(j*.05)+'s'});
  txt.innerHTML=`<span class="k">${x.k}</span><h3>${x.t}</h3><p>${x.d}</p><ul>${x.p.map(q=>`<li>${q}</li>`).join('')}</ul><div class="acts"><a class="btn" href="/storitve/${x.slug}"><span class="dot"></span>Več o storitvi</a><a class="btn btn--ghost" href="#kontakt"><span class="dot"></span>Povpraševanje</a></div>`;
  txt.style.animation='none';void txt.offsetWidth;txt.style.animation='';};
L.addEventListener('pointerover',e=>{const a=e.target.closest('a[data-i]');if(a)show(+a.dataset.i)});
L.addEventListener('focusin',e=>{const a=e.target.closest('a[data-i]');if(a)show(+a.dataset.i)});
show(0);
}}
// ---------- filter referenc ----------
{const c=document.querySelector('.chips'),g=document.getElementById('refGrid');if(c&&g){c.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 c.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));const f=b.dataset.f;
 g.querySelectorAll('.ref').forEach(r=>{r.hidden=!!f&&r.dataset.kat!==f})})}}
// ---------- logotip: na začetek ----------
document.querySelectorAll('a[href="#top"]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();
  window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  history.replaceState(null,'',location.pathname+location.search)}));
// ---------- animacije ----------
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches, FINE=matchMedia('(hover:hover) and (pointer:fine)').matches;
// razdeli naslove na besede
document.querySelectorAll('.section-title,.about .lead,.page-title').forEach(h=>{
  h.classList.add('split','reveal');
  const walk=n=>{[...n.childNodes].forEach(c=>{if(c.nodeType===3){const f=document.createDocumentFragment();c.textContent.split(/(\s+)/).forEach((t,i)=>{if(!t)return;if(/^\s+$/.test(t)){f.appendChild(document.createTextNode(t));return}const w=document.createElement('span');w.className='w';const s=document.createElement('span');s.textContent=t;s.style.transitionDelay=(i*0.035)+'s';w.appendChild(s);f.appendChild(w)});c.replaceWith(f)}else if(c.nodeType===1&&c.tagName!=='BR')walk(c)})};walk(h)});
// tekoči trak
const tick=document.getElementById('tick');
if(tick){const words=['Gradbena dela','Vidni beton','Projektiranje','Lasersko skeniranje','Gradbeni nadzor','Jeklene konstrukcije','Avtodvigalo'];
tick.innerHTML=Array(2).fill(Array(2).fill(words.map(w=>'<span>'+w+'</span>').join('')).join('')).join('');}
// scroll reveal
const io=new IntersectionObserver((es)=>{
  es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}});
},{threshold:.15,rootMargin:'0px 0px -8% 0px'});
document.querySelectorAll('.reveal').forEach(el=>io.observe(el));

if(!RM){
  // ---- scroll: napredek, parallax, trak, črta faz
  const prog=document.getElementById('progress'),heroIn=document.querySelector('.hero-inner'),hero3d=document.querySelector('.hero3d');
  const grids=[...document.querySelectorAll('.gridlines')],pl=document.getElementById('procLine'),pg=document.querySelector('.proc-grid');
  let tx=0,lastY=scrollY,vel=0,ticking=false;
  const onScroll=()=>{
    const y=scrollY,h=document.documentElement.scrollHeight-innerHeight;
    prog.style.transform='scaleX('+(h>0?y/h:0)+')';
    if(y<innerHeight*1.2&&hero3d)hero3d.style.transform='scale('+(1+y/innerHeight*.06)+')';
    grids.forEach(g=>{const r=g.parentElement.getBoundingClientRect();g.style.backgroundPosition='0 '+(r.top*-.15)+'px'});
    if(pg){const r=pg.getBoundingClientRect();const t=Math.min(1,Math.max(0,(innerHeight*.85-r.top)/(r.height+innerHeight*.3)));pl.style.transform='scaleX('+t+')'}
    vel+=(y-lastY)*.4;lastY=y;ticking=false};
  addEventListener('scroll',()=>{if(!ticking){ticking=true;requestAnimationFrame(onScroll)}},{passive:true});onScroll();

  // ---- števci (številke faz, podatki opreme)
  const cio=new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting)return;cio.unobserve(e.target);const el=e.target,txt=el.textContent,m=txt.match(/\d+/);if(!m)return;const end=+m[0],pad=m[0].length,t0=performance.now();
    const st=n=>{const k=Math.min(1,(n-t0)/1100),v=Math.round(end*(1-Math.pow(1-k,3)));el.textContent=txt.replace(m[0],String(v).padStart(pad,'0'));if(k<1)requestAnimationFrame(st)};requestAnimationFrame(st)}),{threshold:.6});
  document.querySelectorAll('.phase .num,.machine .val').forEach(el=>cio.observe(el));

  if(FINE){
    // ---- nagib in sij kartic
    document.querySelectorAll('.svc,.machine,.phase,.scard,.job').forEach(c=>{c.classList.add('tilt','glow');
      c.addEventListener('pointermove',e=>{const r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;c.classList.add('hov');
        c.style.setProperty('--mx',x*100+'%');c.style.setProperty('--my',y*100+'%');c.style.transform='perspective(900px) rotateX('+((.5-y)*7)+'deg) rotateY('+((x-.5)*9)+'deg) translateZ(0)'});
      c.addEventListener('pointerleave',()=>{c.classList.remove('hov');c.style.transform=''})});
    // ---- magnetni gumbi
    document.querySelectorAll('.btn').forEach(b=>{b.classList.add('mag');
      b.addEventListener('pointermove',e=>{const r=b.getBoundingClientRect();b.style.transform='translate('+((e.clientX-r.left-r.width/2)*.25)+'px,'+((e.clientY-r.top-r.height/2)*.35)+'px)'});
      b.addEventListener('pointerleave',()=>{b.style.transform=''})});
    // ---- vezi (pike) sledijo miški
    document.querySelectorAll('.feat .ph,.ref').forEach(p=>{const t=p.querySelector('.ties');if(!t)return;
      p.addEventListener('pointermove',e=>{const r=p.getBoundingClientRect();t.style.transform='translate('+((e.clientX-r.left)/r.width-.5)*-18+'px,'+((e.clientY-r.top)/r.height-.5)*-18+'px)'});
      p.addEventListener('pointerleave',()=>{t.style.transform=''})});
    // ---- kazalec
    const c1=document.getElementById('cur'),c2=document.getElementById('cur2');let mx=-100,my=-100,rx=-100,ry=-100;
    addEventListener('pointermove',e=>{mx=e.clientX;my=e.clientY;c1.style.transform='translate('+mx+'px,'+my+'px)'},{passive:true});
    document.addEventListener('pointerover',e=>c2.classList.toggle('big',!!e.target.closest('a,button,.svc,.ref,input,textarea,select,label')));
    const cl=()=>{rx+=(mx-rx)*.18;ry+=(my-ry)*.18;c2.style.transform='translate('+rx+'px,'+ry+'px)';requestAnimationFrame(cl)};requestAnimationFrame(cl);
  }
}
