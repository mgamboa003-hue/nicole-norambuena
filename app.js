/* Nicole Norambuena · Estudio de belleza — app.js
   Web pública, reservas, "Mi reserva", valoraciones y panel de administración.
   Datos en Supabase. La clave publishable es pública: la seguridad está en las reglas (RLS) de la base. */
{
const SB_URL = 'https://oodzlhqtnudiihlsjzcr.supabase.co';
const SB_KEY = 'sb_publishable_Q_mYnGWBKK88FedDGlSBzg_hZH5rT9r';
const sb = supabase.createClient(SB_URL, SB_KEY);

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const key = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const pk = k => { const [y,m,d] = k.split('-').map(Number); return new Date(y, m-1, d); };
const addDays = (k, n) => { const d = pk(k); d.setDate(d.getDate()+n); return key(d); };
const hm = m => `${pad(Math.floor(m/60))}:${pad(m%60)}`;
const clp = n => '$' + Math.round(n||0).toLocaleString('es-CL');
const durT = m => { const h = Math.floor(m/60), r = m%60; return (h?h+' h':'') + (h&&r?' ':'') + (r?r+' min':''); };
const DAYS = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const MON = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const LENS = [['Corto','Hasta el mentón'],['Medio','Hasta los hombros'],['Largo','Bajo los hombros'],['Extra largo','Media espalda o más']];
const CATS = ['Cabello','Estética','Maquillaje'];
const WCATS = ['Balayage','Mechas','Matizado','Alisado','Color','Corte','Maquillaje','Estética'];
const ACT = ['pendiente','comprobante','confirmada'];
const STL = {pendiente:'Esperando abono',comprobante:'Comprobante por revisar',confirmada:'Confirmada',atendida:'Atendida',noasistio:'No asistió',cancelada:'Cancelada',liberada:'Liberada'};
const BANK_KEYS = ['Nombre','RUT','Banco','Tipo de cuenta','N° de cuenta','Correo'];
const fdate = k => { const d = pk(k); return `${DAYS[d.getDay()].toLowerCase()} ${d.getDate()} de ${MON[d.getMonth()]}`; };
const short = n => { const p = String(n).trim().split(/\s+/); return p[0] + (p[1] ? ' ' + p[1][0] + '.' : ''); };
const waNum = p => { let d = String(p||'').replace(/\D/g,''); if (d.length===9) d='56'+d; if (d.length===8) d='569'+d; return d; };
const waLink = (num, t) => `https://wa.me/${waNum(num)}?text=${encodeURIComponent(t)}`;
const toast = (t) => { let e = $('#toast'); if (!e) { e = document.createElement('div'); e.id='toast'; e.setAttribute('role','status'); e.style.cssText='position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:90;background:#1c1917;color:#faf6f1;padding:10px 18px;border-radius:99px;font-size:15px;max-width:90vw'; document.body.append(e); } e.textContent = t; e.hidden = false; clearTimeout(e._t); e._t = setTimeout(()=>e.hidden=true, 3500); };
const errMsg = e => (e && (e.message || e.error_description)) || 'Algo falló, intenta de nuevo.';
// hora de Chile, sin importar la zona del dispositivo
function cl(){ const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value])); return {k:`${p.year}-${p.month}-${p.day}`, m:(+p.hour)*60+(+p.minute)}; }
const pubURL = p => !p ? '' : /^(https?:|img\/|intro\/|video\/|data:|blob:)/.test(p) ? p : `${SB_URL}/storage/v1/object/public/publico/${p}`;
const params = new URLSearchParams(location.search);

/* ---------- estado ---------- */
// S tiene la misma forma que en la demo, para reutilizar el dibujo
let S = {services:[], works:[], studio:[], hours:[], blocked:[], abono:5000, recos:'', pol:'', comuna:'', insta:'', reviews:[], avg:null, count:0, A:null};
const mapSvc = r => ({id:r.id, cat:r.categoria, name:r.nombre, len:r.varia_largo?1:0, p:r.precios, d:r.minutos, first:r.primera_hora?1:0, photo:r.pide_foto?1:0, activo:r.activo, orden:r.orden});
const mapWork = r => ({id:r.id, title:r.titulo, cat:r.categoria, a:r.despues, b:r.antes, one:r.collage, orden:r.orden, raw:r});

async function loadPublic(){
  const [a, sv, tr, fe, rs, rp] = await Promise.all([
    sb.from('ajustes_publicos').select('*').eq('id',1).single(),
    sb.from('servicios').select('*').eq('activo',true).order('orden'),
    sb.from('trabajos').select('*').order('orden').order('creado',{ascending:false}),
    sb.from('fotos_estudio').select('*').order('orden'),
    sb.rpc('resumen_valoraciones'),
    sb.rpc('valoraciones_publicadas')
  ]);
  const bad = [a,sv,tr,fe,rs,rp].find(x=>x.error);
  if (bad) { console.error(bad.error); toast('No pudimos cargar todo. Revisa tu conexión y recarga.'); }
  const A = a.data || {};
  S.A = A;
  S.hours = A.horario || [];
  S.blocked = A.bloqueados || [];
  S.abono = A.abono ?? 5000;
  S.recos = A.recomendaciones || '';
  S.pol = A.politicas || '';
  S.comuna = A.comuna || '';
  S.insta = A.instagram || '';
  S.services = (sv.data||[]).map(mapSvc);
  S.works = (tr.data||[]).map(mapWork);
  S.studio = fe.data || [];
  S.avg = rs.data?.promedio ?? null; S.count = rs.data?.cantidad ?? 0;
  S.reviews = (rp.data||[]).map(r=>({stars:r.estrellas, text:r.comentario, name:r.nombre, svc:r.servicio, t:r.creada}));
}

/* ---------- componentes ---------- */
const ba = (w, cls='') => w.one && !(w.a && w.b)
  ? `<figure class="ba one ${cls}"><img src="${esc(pubURL(w.one))}" alt="${esc(w.title)}"><span class="wm">Nicole Norambuena</span></figure>`
  : `<figure class="ba ${cls}" style="--x:50%"><img src="${esc(pubURL(w.a))}" alt="Después: ${esc(w.title)}"><img class="bf" src="${esc(pubURL(w.b))}" alt="Antes: ${esc(w.title)}"><span class="tg l">Antes</span><span class="tg r">Después</span><span class="wm">Nicole Norambuena</span><i class="hd"></i><input type="range" min="0" max="100" value="50" aria-label="Comparar antes y después"></figure>`;
const range = (a, f) => { const lo = Math.min(...a), hi = Math.max(...a); return lo===hi ? f(lo) : `${f(lo)} – ${f(hi)}`; };
const lenArt = i => { const e=[60,84,106,130][i], w=i*1.5; return `<svg viewBox="0 0 100 140" aria-hidden="true"><path d="M4 140C4 98 22 80 50 78C78 80 96 98 96 140Z" fill="color-mix(in srgb,var(--mute) 30%,transparent)"/><rect x="43" y="54" width="14" height="26" fill="color-mix(in srgb,var(--mute) 30%,transparent)"/><circle cx="50" cy="38" r="20" fill="color-mix(in srgb,var(--mute) 30%,transparent)"/><path d="M31 40C29 10 71 10 69 40C70 ${e-22} ${71+w} ${e-8} ${71+w} ${e}C60 ${e+4} 40 ${e+4} ${29-w} ${e}C${29-w} ${e-8} 30 ${e-22} 31 40Z" fill="var(--ink)"/><path d="M2 ${e+3}H98" stroke="#e46fa9" stroke-width="2.5" stroke-dasharray="5 4"/></svg>`; };
function dlg(t, html){ $('#dlgT').textContent = t; $('#dlgB').innerHTML = html; $('#dlg').showModal(); }
function shrink(file, max=1400){ return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { const sc = Math.min(1, max/Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width*sc); c.height = Math.round(im.height*sc); c.getContext('2d').drawImage(im,0,0,c.width,c.height); c.toBlob(b => res({blob:b, url:URL.createObjectURL(b), img:im}), 'image/jpeg', .84); }; im.onerror = rej; im.src = r.result; }; r.onerror = rej; r.readAsDataURL(file); }); }
function splitBlobs(im){ return Promise.all([0,1].map(i => new Promise(res => { const h = Math.min(im.height,1400), sc = h/im.height, half = Math.round(im.width*sc/2); const c = document.createElement('canvas'); c.width = half; c.height = h; c.getContext('2d').drawImage(im, i*half/sc, 0, half/sc, im.height, 0, 0, half, h); c.toBlob(b => res({blob:b, url:URL.createObjectURL(b)}), 'image/jpeg', .84); }))); }
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)+Math.random().toString(36).slice(2));

/* ---------- portada animada ---------- */
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
let hi=0, ph='hold0', pt=0, hPause=0;
const heroPairs = () => S.works.filter(w => w.a && w.b);
function setX(x){ const f = $('#heroBA .ba'); if (!f) return; f.style.setProperty('--x', x+'%'); const r = f.querySelector('input'); if (r) r.value = Math.round(x); }
function renderHero(){ const P = heroPairs(); const box = $('#heroBA'); if (!P.length) { box.innerHTML = S.works[0] ? ba(S.works[0],'hba') : ''; return; }
  if (hi >= P.length) hi = 0; const w = P[hi];
  box.innerHTML = ba(w,'hba') + `<span class="hcap">${esc(w.title)}<small>${esc(w.cat)}</small></span><div class="hth">${P.map((p,i)=>`<button data-a="hgo" data-v="${i}" aria-label="Ver ${esc(p.title)}" aria-current="${i===hi}"><img src="${esc(pubURL(p.a))}" alt=""></button>`).join('')}</div>`;
  setX(RM?50:100); ph='hold0'; pt=0; }
function hTick(t){ requestAnimationFrame(hTick); if (RM || document.hidden || $('#vHome').hidden) return; if (t < hPause) return;
  if (!pt) pt = t; const e = t-pt, f = $('#heroBA .ba'); if (!f || !heroPairs().length) return;
  if (ph==='hold0') { if (e>900) { ph='sweep'; pt=t; } }
  else if (ph==='sweep') { const k = Math.min(1, e/3400), z = k<.5 ? 2*k*k : 1-((2-2*k)**2)/2; setX(100-100*z); if (k>=1) { ph='hold'; pt=t; } }
  else if (ph==='hold') { if (e>2200) { ph='out'; pt=t; f.classList.add('fade'); } }
  else if (ph==='out' && e>500) { hi = (hi+1) % heroPairs().length; renderHero(); const g = $('#heroBA .ba'); g.classList.add('fade'); void g.offsetWidth; g.classList.remove('fade'); pt=t; } }
const hHold = () => { hPause = performance.now()+7000; ph='hold'; pt=hPause; };

/* ---------- aparecer al bajar ---------- */
const RVSEL = '#vHome .eye,#vHome .lead,#vHome .acts,#vHome .facts>div,#vHome .hero>div:last-child,#vHome .hero>div:first-child,#vHome .hv .logo,#vHome .strip,#vHome .rvh>div,#vHome .in>.note,#svcTabs,.srow,#egrid figure,.reco,#importante p,#importante details,footer .in>div,#vBook .steps,#vBook h3.cat,#vBook .opt,#vBook .sum,#vBook .cal,#vBook .slots,#vBook .box,#vBook .frm>div,#vBook .frm>.chk,#vBook .frm>button,#bkMain>p';
let rvIO = null;
function splitWords(h){ const t = h.textContent.trim(); h.setAttribute('aria-label', t); h.innerHTML = t.split(/\s+/).map((w,i)=>`<span class="w" aria-hidden="true"><span style="--i:${i}">${esc(w)}</span></span>`).join(' '); }
function rv(){ const d = document.documentElement; if (d.classList.contains('intro') && !d.classList.contains('intro-out')) return; if (!d.classList.contains('rv-on') || !('IntersectionObserver' in window)) return;
  rvIO = rvIO || new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('shown'); rvIO.unobserve(e.target); } }, {rootMargin:'0px 0px -6% 0px', threshold:.1});
  document.querySelectorAll(RVSEL).forEach(el => { if ('rv' in el.dataset) return; el.dataset.rv=''; const sib = [...el.parentElement.children].filter(c=>c.matches(RVSEL)); el.style.setProperty('--d', Math.min(sib.indexOf(el),6)); rvIO.observe(el); });
  document.querySelectorAll('#vHome h1,#vHome h2,#vBook h2,#bkMain h3:not(.cat)').forEach(h => { if (h.classList.contains('split') || h.children.length) return; splitWords(h); h.classList.add('split'); rvIO.observe(h); }); }

/* ---------- inicio ---------- */
let svcCat = 'Cabello';
function renderHome(){
  renderHero();
  const ws = S.works.filter(w=>w.a||w.one); let base = [...ws]; while (ws.length && base.length<8) base = base.concat(ws);
  const fig = (w,h) => `<figure${h?' aria-hidden="true"':''}><img src="${esc(pubURL(w.a||w.one))}" alt="${h?'':esc(w.title)}" loading="lazy"><figcaption>${esc(w.title)}</figcaption></figure>`;
  $('#track').innerHTML = base.map(w=>fig(w)).join('') + base.map(w=>fig(w,1)).join('');
  document.querySelectorAll('#fAbono,.abonoTxt').forEach(e => e.textContent = clp(S.abono));
  const cats = CATS.filter(c => S.services.some(s=>s.cat===c)).concat([...new Set(S.services.map(s=>s.cat))].filter(c=>!CATS.includes(c)));
  if (!cats.includes(svcCat)) svcCat = cats[0] || 'Cabello';
  $('#svcTabs').innerHTML = cats.map(c=>`<button data-a="scat" data-v="${esc(c)}" aria-pressed="${c===svcCat}">${esc(c)}</button>`).join('');
  $('#svcList').innerHTML = S.services.filter(s=>s.cat===svcCat).map(s => { const P = s.len?s.p:[s.p[0]], D = s.len?s.d:[s.d[0]]; return `<div class="srow"><div><h3>${esc(s.name)}</h3><div class="m">${range(D,durT)}${s.first?' · solo a primera hora':''}</div></div><div class="p">${P.length>1?'desde ':''}${clp(Math.min(...P))}<small>${s.len?'según largo':'precio fijo'}</small></div></div>`; }).join('') || '<p class="note">Pronto publicaremos los servicios.</p>';
  // valoraciones
  const has = S.count > 0; $('#valoraciones').hidden = !has; $('#navRv').hidden = !has;
  if (has) { const av = Number(S.avg)||0; $('#rvAvg').textContent = av.toFixed(1).replace('.',','); $('#rvStars').firstElementChild.style.width = (av/5*100)+'%'; $('#rvStars').setAttribute('aria-label', `${av.toFixed(1)} de 5 estrellas`); $('#rvCount').textContent = `${S.count} ${S.count===1?'valoración':'valoraciones'}`;
    const R = S.reviews; let b2 = [...R]; while (R.length && b2.length<8) b2 = b2.concat(R);
    const rc = (r,h) => `<div class="rc"${h?' aria-hidden="true"':''}><span class="st5" aria-label="${r.stars} de 5"><i style="width:${r.stars*20}%"></i></span><p>${esc(r.text)}</p><small><b>${esc(r.name)}</b> · ${esc(r.svc)}</small></div>`;
    $('#rvTrack').innerHTML = b2.map(r=>rc(r)).join('') + b2.map(r=>rc(r,1)).join(''); }
  // estudio
  const st = S.studio.length > 0; $('#estudio').hidden = !st; $('#navEst').hidden = !st;
  $('#egrid').innerHTML = S.studio.map(f=>`<figure><img src="${esc(pubURL(f.foto))}" alt="${esc(f.descripcion||'Estudio de Nicole')}" loading="lazy"></figure>`).join('');
  $('#recoTxt').textContent = S.recos; $('#polTxt').textContent = S.pol;
  if (S.comuna) $('#ftComuna').textContent = S.comuna;
  $('#hrsList').innerHTML = [1,2,3,4,5,6,0].map(i=>`<li><span>${DAYS[i]}</span><span>${S.hours[i]?hm(S.hours[i][0])+' – '+hm(S.hours[i][1]):'Cerrado'}</span></li>`).join('');
  setTimeout(rv, 0);
}

/* ---------- reserva ---------- */
let B = {step:1}, bErr = '', busy = false, OCC = null;
const svc = id => S.services.find(s=>s.id===id);
async function loadOcc(){ const t = cl().k; const {data, error} = await sb.rpc('horas_ocupadas', {desde:t, hasta:addDays(t, (S.A?.dias_max??30)+1)}); if (error) { toast(errMsg(error)); OCC = []; } else OCC = data || []; }
function slots(k, s, len){
  const d = pk(k), h = S.hours[d.getDay()]; if (!h || S.blocked.includes(k)) return [];
  const A = S.A || {}, step = A.paso_min||30, ant = A.anticipacion_min ?? 120, now = cl();
  if (k < now.k || k > addDays(now.k, A.dias_max ?? 30)) return [];
  const dur = s.d[len], out = [], bs = (OCC||[]).filter(b => b.fecha === k);
  for (let t = h[0]; t + dur <= h[1]; t += step) {
    if (s.first && t !== h[0]) break;
    if (k === now.k && t < now.m + ant) continue;
    if (k === addDays(now.k,1) && t + 1440 < now.m + ant) continue;
    if (bs.some(b => t < b.inicio + b.duracion && b.inicio < t + dur)) continue;
    out.push(t);
  }
  return out;
}
function stepsList(){ const s = B.sid && svc(B.sid); return [[1,'Servicio'],[2,'Largo'],[3,'Fecha y hora'],[4,'Tus datos']].filter(x => !(x[0]===2 && s && !s.len)); }
function canGo(n){ if (n===1) return true; if (n===2) return !!B.sid; if (n===3) return B.sid && B.len!=null; if (n===4) return B.date && B.start!=null; return false; }
function renderBook(){
  const s = B.sid && svc(B.sid);
  if (B.step>=3 && OCC===null) { $('#bkMain').innerHTML = '<p class="note">Buscando horas disponibles…</p>'; loadOcc().then(renderBook); return; }
  $('#steps').innerHTML = stepsList().map((x,i)=>`${i?'<i>›</i>':''}<button data-a="step" data-v="${x[0]}" ${x[0]===B.step?'aria-current="step"':''} ${canGo(x[0])?'':'disabled'}>${x[1]}</button>`).join('');
  { const c = $('#steps [aria-current]'), st = $('#steps'); if (c) st.scrollLeft = c.offsetLeft - st.clientWidth/2 + c.clientWidth/2; }
  let h = '';
  if (B.step===1) {
    h = CATS.concat([...new Set(S.services.map(x=>x.cat))].filter(c=>!CATS.includes(c))).map(c => { const L = S.services.filter(v=>v.cat===c); if (!L.length) return ''; return `<h3 class="cat">${esc(c)} <small>${L.length} ${L.length>1?'servicios':'servicio'}</small></h3><div class="opts" style="margin-bottom:32px">${L.map(v => { const P = v.len?v.p:[v.p[0]], D = v.len?v.d:[v.d[0]]; return `<button class="opt" data-a="pick" data-v="${v.id}" aria-pressed="${B.sid===v.id}"><b>${esc(v.name)}</b><span class="pr"><em>${P.length>1?'desde ':''}${clp(Math.min(...P))}</em><span class="du">${range(D,durT)}</span></span></button>`; }).join('')}</div>`; }).join('') || '<p class="note">Aún no hay servicios disponibles.</p>';
  } else if (B.step===2) {
    h = `<h3>¿Cómo es el largo de tu cabello?</h3><p class="note">Fíjate en dónde llega tu cabello por la espalda. Si tienes mucho volumen, elige el largo siguiente.</p><div class="opts">${LENS.map((L,i)=>`<button class="opt lz" data-a="len" data-v="${i}" aria-pressed="${B.len===i}">${lenArt(i)}<span><b>${L[0]}</b><span>${L[1]}<br>${clp(s.p[i])} · ${durT(s.d[i])}</span></span></button>`).join('')}</div>${s.photo?'<p class="note" style="margin-top:14px">Para este servicio te pediremos una foto de tu cabello en el siguiente paso.</p>':''}`;
  } else if (B.step===3) {
    const t0 = cl().k, days = []; for (let i=0; i<=(S.A?.dias_max??30); i++) days.push(addDays(t0,i));
    const d0 = pk(days[0]); let cells = ['Lu','Ma','Mi','Ju','Vi','Sá','Do'].map(x=>`<div class="dn">${x}</div>`).join(''), curM = d0.getMonth();
    cells += `<div class="mo">${cap(MON[curM])} ${d0.getFullYear()}</div>` + '<span></span>'.repeat((d0.getDay()+6)%7);
    for (const k of days) { const d = pk(k); if (d.getMonth()!==curM) { curM = d.getMonth(); cells += `<div class="mo">${cap(MON[curM])} ${d.getFullYear()}</div>` + '<span></span>'.repeat((d.getDay()+6)%7); } const n = slots(k,s,B.len).length; cells += `<button data-a="day" data-v="${k}" ${n?'':'disabled'} aria-pressed="${B.date===k}" aria-label="${fdate(k)}${n?'':' sin horas'}">${d.getDate()}</button>`; }
    const sl = B.date ? slots(B.date,s,B.len) : [];
    h = `<h3>Elige el día</h3><p class="note">Duración de tu servicio: ${durT(s.d[B.len])}.${s.first?' Este servicio se agenda solo a primera hora.':''}</p><div class="cal">${cells}</div>${B.date?`<h3 style="margin-top:28px">Horas libres el ${fdate(B.date)}</h3><div class="slots">${sl.map(t=>`<button data-a="slot" data-v="${t}" aria-pressed="${B.start===t}">${hm(t)}</button>`).join('')||'<p class="note">No quedan horas este día.</p>'}</div>`:''}`;
  } else if (B.step===4) {
    h = `<form class="frm" id="bkF"><h3>Tus datos</h3>
    <div><label for="fName">Nombre y apellido</label><input id="fName" autocomplete="name" value="${esc(B.name||'')}" required></div>
    <div><label for="fPhone">WhatsApp</label><input id="fPhone" type="tel" autocomplete="tel" placeholder="+56 9 1234 5678" value="${esc(B.phone||'')}" required></div>
    <div><label for="fEmail">Correo (ahí te llegan la confirmación y los avisos)</label><input id="fEmail" type="email" autocomplete="email" placeholder="tucorreo@gmail.com" value="${esc(B.email||'')}" required></div>
    <div><label for="fNotes">Comentario (opcional)</label><input id="fNotes" value="${esc(B.notes||'')}" maxlength="300" placeholder="Ej.: quiero un tono más frío"></div>
    ${s.photo?`<div><label for="fPhoto">Foto de tu cabello actual (opcional, ayuda a calcular el tiempo)</label><input id="fPhoto" type="file" accept="image/*"></div>`:''}
    <div class="box"><b>Antes de confirmar</b><ul><li>Abono de ${clp(S.abono)}, se descuenta del total.</li><li>Tienes ${S.A?.plazo_abono_min??60} minutos para enviar el comprobante o coordinar el pago en efectivo; si no, la hora se libera.</li><li>Cambios de hora con mínimo 24 horas de anticipación, una sola vez.</li><li>Si cancelas con menos de 24 horas o no asistes, pierdes el abono.</li><li>Tolerancia máxima de 15 minutos de atraso.</li></ul><p style="margin:10px 0 0"><button type="button" class="btn o sm" data-a="pol">Ver políticas completas</button></p></div>
    <label class="chk"><input type="checkbox" id="fOk" ${B.ok?'checked':''}> <span>Leí y acepto las políticas de reserva y abono.</span></label>
    <p class="note" style="margin:0">Usamos tu nombre, WhatsApp y correo solo para gestionar tu reserva y enviarte los avisos de tu hora.</p>
    ${bErr?`<p class="err" role="alert">${esc(bErr)}</p>`:''}
    <button class="btn pk" type="submit" ${busy?'disabled':''}>${busy?'Reservando…':'Reservar'}</button></form>`;
  }
  $('#bkMain').innerHTML = h;
  if (B.step===4) { $('#bkF').addEventListener('submit', submitBook); ['fName','fPhone','fEmail','fNotes'].forEach(i => $('#'+i).addEventListener('input', e => { B[{fName:'name',fPhone:'phone',fEmail:'email',fNotes:'notes'}[i]] = e.target.value; })); $('#fOk').addEventListener('change', e => B.ok = e.target.checked); }
  renderSum(); rv();
}
function sumHTML(o){ return `<h3>Tu reserva</h3><dl>${o.svc?`<dt>Servicio</dt><dd>${esc(o.svc)}</dd>`:''}${o.len!=null?`<dt>Largo</dt><dd>${LENS[o.len][0]}</dd>`:''}${o.dur?`<dt>Duración</dt><dd>${durT(o.dur)}</dd>`:''}${o.date?`<dt>Día</dt><dd>${fdate(o.date)}</dd>`:''}${o.start!=null?`<dt>Hora</dt><dd>${hm(o.start)}</dd>`:''}</dl>${o.price!=null?`<dl class="tot"><dt>Total</dt><dd>${clp(o.price)}</dd><dt>Abono</dt><dd>${clp(o.abono)}</dd><dt><b>En el estudio</b></dt><dd><b>${clp(o.price-o.abono)}</b></dd></dl>`:''}`; }
function renderSum(){ const s = B.sid && svc(B.sid); if (!s) { $('#bkSum').innerHTML = '<h3>Tu reserva</h3><p class="note">Elige un servicio para comenzar.</p>'; return; }
  $('#bkSum').innerHTML = sumHTML({svc:s.name, len:s.len&&B.len!=null?B.len:null, dur:B.len!=null?s.d[B.len]:null, date:B.date, start:B.start, price:B.len!=null?s.p[B.len]:null, abono:S.abono}); }
async function submitBook(e){
  e.preventDefault(); if (busy) return; const s = svc(B.sid);
  B.name = $('#fName').value.trim(); B.phone = $('#fPhone').value.trim(); B.email = $('#fEmail').value.trim(); B.notes = $('#fNotes').value.trim();
  if (!B.name || B.phone.replace(/\D/g,'').length < 8) { bErr = 'Ingresa tu nombre y un número de WhatsApp válido.'; return renderBook(); }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(B.email)) { bErr = 'Ingresa un correo válido: ahí te llegan la confirmación y los avisos.'; return renderBook(); }
  if (!$('#fOk').checked) { bErr = 'Para reservar debes aceptar las políticas.'; return renderBook(); }
  bErr = ''; busy = true; renderBook();
  try {
    let foto = null; const ph = $('#fPhoto')?.files?.[0];
    if (ph) { try { const r = await shrink(ph, 1200); const path = `cabello/${uid()}.jpg`; const up = await sb.storage.from('privado').upload(path, r.blob, {contentType:'image/jpeg'}); if (!up.error) foto = path; } catch (x) { /* la foto es opcional */ } }
    const {data, error} = await sb.rpc('crear_reserva', {p_servicio:s.id, p_largo:B.len, p_fecha:B.date, p_inicio:B.start, p_nombre:B.name, p_telefono:B.phone, p_email:B.email, p_notas:B.notes||null, p_foto:foto});
    if (error) throw error;
    busy = false; OCC = null; const tok = data.token; B = {step:1};
    try { const L = JSON.parse(localStorage.getItem('nnReservas')||'[]'); L.unshift(tok); localStorage.setItem('nnReservas', JSON.stringify(L.slice(0,5))); } catch (x) {}
    history.replaceState(null, '', `?r=${tok}#mi-reserva`); MT = tok; route(); window.scrollTo(0,0);
  } catch (err) {
    busy = false; bErr = errMsg(err);
    if (/ocuparse|horario|hora ya/i.test(bErr)) { OCC = null; B.step = 3; B.start = null; }
    renderBook();
  }
}

/* ---------- mi reserva ---------- */
let MT = params.get('r'), MR = null, mPoll = null, mUp = false;
async function loadMine(){ if (!MT) { MR = null; return; } const {data, error} = await sb.rpc('ver_reserva', {p_token:MT}); if (error) { toast(errMsg(error)); return; } MR = data; MR && (MR._at = Date.now()); }
function mLeft(){ return MR && MR.segundos_restantes != null ? Math.max(0, MR.segundos_restantes - Math.floor((Date.now()-MR._at)/1000)) : 0; }
const mmss = s => `${pad(Math.floor(s/60))}:${pad(s%60)}`;
function renderMine(){
  const m = $('#mineMain'), sm = $('#mineSum');
  if (!MT || !MR) { m.innerHTML = `<div class="box"><h3>No encontramos tu reserva</h3><p>Revisa el enlace que te llegó por correo.</p><a class="btn" href="#reservar">Reservar una hora</a></div>`; sm.innerHTML=''; return; }
  const r = MR, st = (r.estado==='pendiente' && mLeft()===0) ? 'liberada' : r.estado, wa = r.whatsapp;
  sm.innerHTML = sumHTML({svc:r.servicio, len:r.largo, dur:r.duracion, date:r.fecha, start:r.inicio, price:r.precio, abono:r.abono}) + `<p style="margin:12px 0 0"><span class="st">${STL[st]||st}</span></p>`;
  const waTxt = `Hola Nicole, tengo una reserva de ${r.servicio} el ${fdate(r.fecha)} a las ${hm(r.inicio)}`;
  let h = '';
  if (st==='pendiente') h = `<h3>Hola ${esc(r.nombre)}, tu hora está reservada</h3><p>Envía el comprobante del abono de <b>${clp(r.abono)}</b> o coordina el pago en efectivo antes de que termine el tiempo.</p><div class="cd" id="cd" aria-live="off">${mmss(mLeft())}</div><p class="note">tiempo restante</p>
    ${r.banco?`<div class="box" style="margin:20px 0"><b>Datos para la transferencia</b><dl class="bank">${BANK_KEYS.filter(k=>r.banco[k]).map(k=>`<dt>${esc(k)}</dt><dd>${esc(r.banco[k])}</dd>`).join('')}<dt>Monto</dt><dd>${clp(r.abono)}</dd></dl><button class="btn o sm" data-a="copy">Copiar datos</button></div>`:''}
    <div class="frm"><div><label for="fProof">Sube tu comprobante (pantallazo o PDF)</label><input id="fProof" type="file" accept="image/*,application/pdf" ${mUp?'disabled':''}></div>${mUp?'<p class="note">Subiendo comprobante…</p>':''}
    ${wa?`<p class="note">¿Prefieres pagar en efectivo o tienes dudas? <a href="${esc(waLink(wa, waTxt+' y quiero coordinar el abono en efectivo.'))}" target="_blank" rel="noopener">Escríbele a Nicole por WhatsApp</a> dentro del plazo.</p>`:''}</div>`;
  else if (st==='comprobante') h = `<div class="box ok"><h3>¡Comprobante recibido!</h3><p style="margin:0">Nicole lo revisará y te llegará la confirmación a tu correo. Tu hora ya no se libera.</p></div>`;
  else if (st==='confirmada') h = `<div class="box ok"><h3>¡Tu hora está confirmada! 💗</h3><p style="margin:0">El día antes te llegarán a tu correo las recomendaciones para tu cita.</p>${r.direccion?`<p style="margin:12px 0 0"><b style="font-weight:500">Dirección:</b> ${esc(r.direccion)}</p>`:''}</div>`;
  else if (st==='liberada') h = `<div class="box"><h3>Tu hora fue liberada</h3><p>No recibimos el abono dentro del plazo.</p><a class="btn" href="#reservar">Reservar de nuevo</a></div>`;
  else if (st==='atendida') h = `<div class="box"><h3>¡Gracias por venir! 💗</h3><p style="margin:0">Pronto te llegará a tu correo una encuesta cortita para saber cómo te fue.</p></div>`;
  else h = `<div class="box"><h3>Reserva ${esc((STL[st]||st).toLowerCase())}</h3><a class="btn" href="#reservar">Reservar una hora</a></div>`;
  if (['pendiente','comprobante','confirmada'].includes(st)) h += `<p class="note" style="margin:14px 0 0">📩 Te enviamos un correo con los detalles de tu reserva. Si no lo ves en unos minutos, revisa tu carpeta de spam o promociones y márcalo como "No es spam".</p>`;
  if (ACT.includes(st)) {
    h += `<div class="box" style="margin-top:20px"><b>¿Necesitas cambiar tu hora o tienes dudas?</b><p class="note">${r.puede_cambiar?'Puedes pedir un cambio una sola vez, hasta 24 horas antes.':r.reagendada?'Ya usaste tu cambio de hora para esta reserva.':'Faltan menos de 24 horas: ya no es posible cambiar la hora.'}</p>${wa?`<a class="btn o sm" href="${esc(waLink(wa, waTxt+(r.puede_cambiar?' y necesito cambiarla.':'.')))}" target="_blank" rel="noopener">Escribir a Nicole por WhatsApp</a><p class="note" style="margin:8px 0 0">WhatsApp de Nicole: ${esc(wa)}</p>`:''}</div>`;
  }
  m.innerHTML = h;
  $('#fProof')?.addEventListener('change', upProof);
}
async function upProof(e){
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 5*1024*1024 && !f.type.startsWith('image/')) { toast('El archivo pesa más de 5 MB.'); return; }
  mUp = true; renderMine();
  try {
    let blob = f, ext = (f.name.split('.').pop()||'jpg').toLowerCase(), type = f.type;
    if (f.type.startsWith('image/')) { const r = await shrink(f, 1600); blob = r.blob; ext = 'jpg'; type = 'image/jpeg'; }
    const path = `comprobantes/${MT}/${Date.now()}.${ext}`;
    const up = await sb.storage.from('privado').upload(path, blob, {contentType:type}); if (up.error) throw up.error;
    const {error} = await sb.rpc('marcar_comprobante', {p_token:MT, p_ruta:path}); if (error) throw error;
    await loadMine(); toast('Comprobante enviado');
  } catch (err) { toast(errMsg(err)); }
  mUp = false; renderMine();
}

/* ---------- valorar ---------- */
let RT = {tok:params.get('v'), stars:+(params.get('e')||0), data:null, done:false, busy:false};
const SLAB = ['','Muy mala','Mala','Regular','Buena','¡Excelente!'];
async function loadRate(){ if (!RT.tok) return; const {data, error} = await sb.rpc('datos_encuesta', {p_token:RT.tok}); if (error) toast(errMsg(error)); RT.data = data; }
function renderRate(){
  const box = $('#rateBox'), d = RT.data;
  if (!d) { box.innerHTML = '<h2>Valora tu atención</h2><p>El enlace para valorar llega a tu correo después de tu hora con Nicole.</p><a class="btn" href="#inicio">Volver al inicio</a>'; return; }
  if (RT.done) { box.innerHTML = `<h2>¡Gracias, ${esc(d.nombre)}! 💗</h2><p>Tu valoración le llega a Nicole y le ayuda mucho.</p>${RT.stars===5&&S.A?.google_url?`<div class="box" style="border-radius:18px;padding:16px;border:1px solid var(--line)"><b style="font-weight:500">¿Nos dejas tu reseña en Google también?</b><p class="note" style="margin:6px 0 10px">Así más personas conocen el trabajo de Nicole.</p><a class="btn o sm" href="${esc(S.A.google_url)}" target="_blank" rel="noopener">Dejar reseña en Google</a></div>`:''}<a class="btn" href="#inicio">Volver al inicio</a>`; return; }
  if (!d.puede) { box.innerHTML = '<h2>Este enlace ya fue usado</h2><p>¡Gracias por tomarte el tiempo! 💗</p><a class="btn" href="#inicio">Volver al inicio</a>'; return; }
  box.innerHTML = `<img class="logo" src="logo.png" alt="Nicole Norambuena"><h2 style="margin:0">¿Cómo te fue con tu ${esc(String(d.servicio).toLowerCase())}?</h2><p class="note" style="margin:0">${fdate(d.fecha)} · ${hm(d.inicio)}</p>
  <div class="stars" role="radiogroup" aria-label="Valoración">${[1,2,3,4,5].map(k=>`<button role="radio" aria-checked="${RT.stars===k}" aria-label="${k} de 5 estrellas" data-a="star" data-v="${k}" class="${k<=RT.stars?'on':''}">★</button>`).join('')}</div>
  <div class="slab">${SLAB[RT.stars]||''}</div>
  <div><label for="rTxt">Cuéntanos más (opcional)</label><textarea id="rTxt" maxlength="400" placeholder="¿Qué te gustó? ¿Qué mejorarías?">${esc(RT.txt||'')}</textarea></div>
  <label class="chk"><input type="checkbox" id="rPub" ${RT.pub?'checked':''}> <span>Acepto que mi comentario se publique en la web como <b style="font-weight:500">${esc(d.nombre_publico)}</b></span></label>
  <button class="btn" data-a="rsend" ${RT.stars&&!RT.busy?'':'disabled'}>${RT.busy?'Enviando…':'Enviar valoración'}</button>`;
  $('#rTxt').addEventListener('input', e => RT.txt = e.target.value); $('#rPub').addEventListener('change', e => RT.pub = e.target.checked);
}
async function sendRate(){ if (!RT.stars || RT.busy) return; RT.busy = true; renderRate();
  const {error} = await sb.rpc('enviar_valoracion', {p_token:RT.tok, p_estrellas:RT.stars, p_comentario:RT.txt||'', p_publicar:!!RT.pub});
  RT.busy = false; if (error) { toast(errMsg(error)); renderRate(); return; } RT.done = true; renderRate(); window.scrollTo(0,0); }

/* =====================================================================
   PANEL
   ===================================================================== */
let ptab = 'agenda', hist = false, P = {res:[], rev:[], mail:[], priv:null, allSvc:[]}, wDraft = {}, me = null;
const PT = [['agenda','Agenda'],['trabajos','Trabajos'],['estudio','Fotos del estudio'],['servicios','Servicios'],['horario','Horario y pagos'],['textos','Textos'],['valoraciones','Valoraciones'],['correos','Correos']];
async function panelAuth(){
  const {data} = await sb.auth.getSession(); const ses = data.session;
  if (!ses) { me = null; $('#pLogin').hidden = false; $('#pApp').hidden = true; return false; }
  const {data:ok} = await sb.rpc('es_admin');
  if (!ok) { await sb.auth.signOut(); $('#lErr').textContent = 'Esta cuenta no tiene acceso al panel.'; $('#pLogin').hidden = false; $('#pApp').hidden = true; return false; }
  me = ses.user; $('#pLogin').hidden = true; $('#pApp').hidden = false; $('#pUser').textContent = me.email; return true;
}
async function loadPanel(){
  const t = cl().k;
  const q = hist
    ? sb.from('reservas').select('*').or(`fecha.lt.${t},estado.not.in.(pendiente,comprobante,confirmada)`).order('fecha',{ascending:false}).order('inicio',{ascending:false}).limit(80)
    : sb.from('reservas').select('*').gte('fecha', addDays(t,-1)).in('estado', ACT).order('fecha').order('inicio');
  const [r, v, m, pv, sv] = await Promise.all([q, sb.from('valoraciones').select('*').order('creada',{ascending:false}), sb.from('correos').select('id,para,asunto,tipo,creado,enviado,error').order('id',{ascending:false}).limit(60), sb.from('ajustes_privados').select('*').eq('id',1).single(), sb.from('servicios').select('*').order('orden')]);
  for (const x of [r,v,m,pv,sv]) if (x.error) { toast(errMsg(x.error)); break; }
  P.res = r.data||[]; P.rev = v.data||[]; P.mail = m.data||[]; P.priv = pv.data||{}; P.allSvc = (sv.data||[]).map(mapSvc);
}
const startTs = b => pk(b.fecha).getTime() + b.inicio*60000;
const pendLeft = b => Math.max(0, (S.A?.plazo_abono_min??60)*60 - Math.floor((Date.now()-new Date(b.creada).getTime())/1000));
function renderPanel(){
  $('#ptabs').innerHTML = PT.map(([k,t])=>`<button role="tab" data-a="ptab" data-v="${k}" aria-selected="${ptab===k}">${t}</button>`).join('');
  const Pb = $('#pBody'), now = cl(), tk = now.k;
  if (ptab==='agenda') {
    const list = P.res.filter(b => hist || !(b.estado==='pendiente' && pendLeft(b)===0));
    const cnt = st => P.res.filter(b=>b.estado===st && (st!=='pendiente'||pendLeft(b)>0)).length;
    let h = hist ? '' : `<div class="kp"><div><b>${P.res.filter(b=>b.fecha===tk&&ACT.includes(b.estado)).length}</b>citas hoy</div><div><b>${cnt('pendiente')}</b>esperando abono</div><div><b>${cnt('comprobante')}</b>comprobantes por revisar</div><div><b>${cnt('confirmada')}</b>confirmadas</div></div>`;
    h += `<div class="tabs"><button data-a="hist" data-v="0" aria-pressed="${!hist}">Próximas</button><button data-a="hist" data-v="1" aria-pressed="${hist}">Historial</button></div>`;
    const tmk = addDays(tk,1), tom = hist ? [] : P.res.filter(b=>b.fecha===tmk && b.estado==='confirmada');
    if (tom.length) h += `<div class="pc" style="margin-bottom:8px"><h3 style="margin:0">Recordatorios de mañana</h3><p class="note" style="margin:0">Un toque abre WhatsApp con las recomendaciones listas para enviar.</p>${tom.map(b=>`<div class="row" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:10px"><span>${hm(b.inicio)} · ${esc(b.nombre)}</span>${b.recordatorio_wa?'<span class="st" style="background:var(--pink)">Enviado</span>':`<a class="btn sm" href="${esc(waLink(b.telefono, S.recos))}" target="_blank" rel="noopener" data-a="wrem" data-v="${b.id}">Enviar recordatorio</a>`}</div>`).join('')}</div>`;
    let last = ''; for (const b of list) { if (b.fecha!==last) { last = b.fecha; h += `<div class="day">${fdate(b.fecha).replace(/^./,c=>c.toUpperCase())}</div>`; } h += apRow(b); }
    Pb.innerHTML = h + (list.length ? '' : '<p class="note">No hay citas aquí.</p>');
  }
  else if (ptab==='trabajos') {
    Pb.innerHTML = `<div class="pg"><div class="pc"><h3>Subir un trabajo</h3>
    <div><label for="wT">Título</label><input id="wT" placeholder="Ej.: Balayage caramelo" value="${esc(wDraft.title||'')}"></div>
    <div><label for="wC">Categoría</label><select id="wC">${WCATS.map(c=>`<option ${wDraft.cat===c?'selected':''}>${c}</option>`).join('')}</select></div>
    <div class="tabs" style="margin:0"><button data-a="wmode" data-v="2" aria-pressed="${wDraft.mode!=='c'}">Antes y después</button><button data-a="wmode" data-v="c" aria-pressed="${wDraft.mode==='c'}">Collage</button></div>
    ${wDraft.mode==='c'?`<div><label for="wCol">Collage (una foto con el antes y el después)</label><input id="wCol" type="file" accept="image/*"></div><label class="chk"><input type="checkbox" id="wSplit" ${wDraft.split!==false?'checked':''}> <span>Es mitad y mitad: cortarlo y hacer el deslizador</span></label>`:`<div><label for="wB">Foto de antes</label><input id="wB" type="file" accept="image/*"></div><div><label for="wA">Foto de después</label><input id="wA" type="file" accept="image/*"></div>`}
    <div id="wPrev">${wDraft.prev?ba(wDraft.prev):'<p class="note">Aquí aparece la vista previa. La firma se agrega sola.</p>'}</div>
    <button class="btn pk" data-a="wpub" ${wDraft.prev&&!wDraft.busy?'':'disabled'}>${wDraft.busy?'Subiendo…':'Publicar en la web'}</button></div>
    ${S.works.map((w,i)=>`<div class="pc">${ba(w)}<div class="row" style="justify-content:space-between"><span>${esc(w.title)} · <span class="note">${esc(w.cat)}</span></span><span class="row"><button class="btn o sm" data-a="wup" data-v="${w.id}" ${i?'':'disabled'} aria-label="Mover antes">↑</button><button class="btn o sm" data-a="wdel" data-v="${w.id}">Quitar</button></span></div></div>`).join('')}</div>`;
    ['wT','wC'].forEach(i => $('#'+i).addEventListener('input', e => { wDraft[i==='wT'?'title':'cat'] = e.target.value; }));
    ['wB','wA','wCol'].forEach(i => { const el = $('#'+i); if (el) el.addEventListener('change', wFile); }); $('#wSplit')?.addEventListener('change', e => { wDraft.split = e.target.checked; wBuild(); });
  }
  else if (ptab==='estudio') {
    Pb.innerHTML = `<div class="pg"><div class="pc"><h3>Subir foto del estudio</h3><div><label for="eF">Foto</label><input id="eF" type="file" accept="image/*"></div><div><label for="eD">Descripción corta (opcional)</label><input id="eD" placeholder="Ej.: Sillón y espejo"></div><button class="btn pk" data-a="eup">Subir</button><p class="note" style="margin:0">La sección "El estudio" aparece en la web cuando hay al menos una foto.</p></div>
    ${S.studio.map(f=>`<div class="pc"><img src="${esc(pubURL(f.foto))}" alt="" style="border-radius:12px;aspect-ratio:4/3;object-fit:cover;width:100%"><div class="row" style="justify-content:space-between"><span>${esc(f.descripcion||'')}</span><button class="btn o sm" data-a="edel" data-v="${f.id}">Quitar</button></div></div>`).join('')}</div>`;
  }
  else if (ptab==='servicios') {
    Pb.innerHTML = `<p class="note">Los cambios se guardan al salir de cada casilla. "Varía por largo" activa los 4 precios y tiempos.</p><div class="pg">${P.allSvc.map(s=>`<div class="pc" ${s.activo?'':'style="opacity:.6"'}>
    <input aria-label="Nombre del servicio" data-f="name" data-id="${s.id}" value="${esc(s.name)}">
    <div class="row"><select aria-label="Categoría" data-f="cat" data-id="${s.id}" style="width:auto">${CATS.map(c=>`<option ${s.cat===c?'selected':''}>${c}</option>`).join('')}</select>
    <label class="chk"><input type="checkbox" data-f="len" data-id="${s.id}" ${s.len?'checked':''}><span>Varía por largo</span></label></div>
    <div class="row"><label class="chk"><input type="checkbox" data-f="first" data-id="${s.id}" ${s.first?'checked':''}><span>Solo a primera hora</span></label><label class="chk"><input type="checkbox" data-f="photo" data-id="${s.id}" ${s.photo?'checked':''}><span>Pide foto</span></label><label class="chk"><input type="checkbox" data-f="activo" data-id="${s.id}" ${s.activo?'checked':''}><span>Visible</span></label></div>
    <div class="lt"><span></span>${(s.len?LENS:[['Precio único']]).map(l=>`<span>${l[0]}</span>`).join('')}${s.len?'':'<span></span><span></span><span></span>'}
    <span>Precio</span>${(s.len?[0,1,2,3]:[0]).map(i=>`<input inputmode="numeric" aria-label="Precio ${s.len?LENS[i][0]:''}" data-f="p" data-i="${i}" data-id="${s.id}" value="${s.p[i]}">`).join('')}${s.len?'':'<span></span><span></span><span></span>'}
    <span>Minutos</span>${(s.len?[0,1,2,3]:[0]).map(i=>`<input inputmode="numeric" aria-label="Minutos ${s.len?LENS[i][0]:''}" data-f="d" data-i="${i}" data-id="${s.id}" value="${s.d[i]}">`).join('')}${s.len?'':'<span></span><span></span><span></span>'}</div>
    <button class="btn o sm" data-a="sdel" data-v="${s.id}">Eliminar servicio</button></div>`).join('')}</div><p style="margin-top:16px"><button class="btn" data-a="sadd">Agregar servicio</button></p>`;
  }
  else if (ptab==='horario') {
    const A = S.A||{}, pv = P.priv||{}, bk = pv.banco||{};
    Pb.innerHTML = `<div class="pg" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))"><div class="pc"><h3>Semana tipo</h3>${[1,2,3,4,5,6,0].map(i=>{const h=S.hours[i];return `<div class="hrow"><b style="font-weight:500">${DAYS[i]}</b><label class="chk"><input type="checkbox" data-f="hopen" data-i="${i}" ${h?'checked':''}><span>Abre</span></label><input type="time" step="1800" aria-label="Abre ${DAYS[i]}" data-f="h0" data-i="${i}" value="${h?hm(h[0]):'10:00'}" ${h?'':'disabled'}><input type="time" step="1800" aria-label="Cierra ${DAYS[i]}" data-f="h1" data-i="${i}" value="${h?hm(h[1]):'19:00'}" ${h?'':'disabled'}></div>`}).join('')}
    <h3 style="margin-top:18px">Bloquear un día</h3><div class="row"><input type="date" id="blk" style="width:auto"><button class="btn sm" data-a="blk">Bloquear</button></div>${S.blocked.map(k=>`<div class="row" style="justify-content:space-between"><span>${fdate(k)}</span><button class="btn o sm" data-a="unblk" data-v="${k}">Desbloquear</button></div>`).join('')}
    <h3 style="margin-top:18px">Reglas de reserva</h3>
    <div><label>Reservar con al menos (horas de anticipación)<input inputmode="numeric" data-f="ant" value="${Math.round((A.anticipacion_min??120)/60)}"></label></div>
    <div><label>Reservar hasta (días hacia adelante)<input inputmode="numeric" data-f="dmax" value="${A.dias_max??30}"></label></div>
    <div><label>Plazo para enviar el abono (minutos)<input inputmode="numeric" data-f="plazo" value="${A.plazo_abono_min??60}"></label></div></div>
    <div class="pc"><h3>Abono y pagos</h3><div><label>Monto del abono<input inputmode="numeric" data-f="abono" value="${S.abono}"></label></div>${BANK_KEYS.map(k=>`<div><label>${esc(k)}<input data-f="bank" data-k="${esc(k)}" value="${esc(bk[k]||'')}"></label></div>`).join('')}
    <h3 style="margin-top:18px">Datos privados</h3><p class="note" style="margin:0">Solo los ve quien ya reservó.</p>
    <div><label>WhatsApp de Nicole<input data-f="wa" value="${esc(pv.whatsapp||'')}"></label></div>
    <div><label>Dirección exacta (se envía con la hora confirmada)<input data-f="dir" value="${esc(pv.direccion||'')}"></label></div>
    <div><label>Correo para avisos de Nicole<input type="email" data-f="aviso" value="${esc(pv.correo_aviso||'')}"></label></div>
    <h3 style="margin-top:18px">Datos públicos</h3>
    <div><label>Comuna que se muestra en la web<input data-f="comuna" value="${esc(S.comuna)}"></label></div>
    <div><label>Enlace a la ficha de Google (para pedir reseñas)<input data-f="google" placeholder="https://g.page/r/…" value="${esc(A.google_url||'')}"></label></div></div></div>`;
  }
  else if (ptab==='textos') {
    Pb.innerHTML = `<div class="pg" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))"><div class="pc"><h3>Recomendaciones (correo del día anterior)</h3><textarea data-f="recos" aria-label="Recomendaciones">${esc(S.recos)}</textarea></div><div class="pc"><h3>Políticas de reserva</h3><textarea data-f="pol" aria-label="Políticas">${esc(S.pol)}</textarea></div></div>`;
  }
  else if (ptab==='valoraciones') {
    const R = P.rev, av = R.length ? R.reduce((a,r)=>a+r.estrellas,0)/R.length : 0, pend = R.filter(r=>r.estado==='pendiente'), rest = R.filter(r=>r.estado!=='pendiente');
    const card = r => `<div class="pc"><div class="row" style="justify-content:space-between"><b style="font-weight:500">${esc(r.nombre_publico)}</b><span class="st5" aria-label="${r.estrellas} de 5"><i style="width:${r.estrellas*20}%"></i></span></div><div class="note">${esc(r.servicio_nombre)} · ${new Date(r.creada).toLocaleDateString('es-CL',{day:'numeric',month:'short'})}</div>${r.comentario?`<p style="margin:0">${esc(r.comentario)}</p>`:'<p class="note" style="margin:0">Sin comentario.</p>'}${r.publicar?'':'<p class="note" style="margin:0">No autorizó publicar su comentario: solo cuenta en el promedio.</p>'}<div class="row">${r.estado==='pendiente'?`${r.publicar&&r.comentario?`<button class="btn sm" data-a="rvok" data-v="${r.id}">Publicar</button>`:''}<button class="btn o sm" data-a="rvno" data-v="${r.id}">${r.publicar&&r.comentario?'No publicar':'Listo'}</button>`:r.estado==='publicada'?`<span class="st" style="background:var(--pink)">Publicada</span><button class="btn o sm" data-a="rvno" data-v="${r.id}">Ocultar</button>`:`<span class="st">No publicada</span>${r.publicar&&r.comentario?`<button class="btn o sm" data-a="rvok" data-v="${r.id}">Publicar</button>`:''}`}</div></div>`;
    Pb.innerHTML = `<div class="kp"><div><b>${av?av.toFixed(1).replace('.',','):'–'}</b>promedio</div><div><b>${R.length}</b>valoraciones</div><div><b>${pend.length}</b>por revisar</div></div><p class="note">El promedio considera todas las valoraciones, publicadas o no. Revisa solo que los comentarios no sean ofensivos ni tengan datos personales: si se ven solo notas perfectas, la gente desconfía.</p>${pend.length?`<h3 style="margin-top:20px">Por revisar</h3><div class="pg">${pend.map(card).join('')}</div>`:''}<h3 style="margin-top:24px">Todas</h3><div class="pg">${rest.map(card).join('')||'<p class="note">Aún no hay valoraciones.</p>'}</div>`;
  }
  else if (ptab==='correos') {
    Pb.innerHTML = `<p class="note">Correos automáticos generados por el sistema. "En cola" significa que aún no salen: se envían desde el Gmail cuando esté conectado.</p>${P.mail.map(m=>`<div class="msg"><small>Para ${esc(m.para)} · ${new Date(m.creado).toLocaleString('es-CL',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})} · ${m.enviado?'Enviado':m.error?'Error: '+esc(m.error):'En cola'}</small><b style="font-weight:500">${esc(m.asunto)}</b></div>`).join('')||'<p class="note">Aún no hay correos.</p>'}`;
  }
}
function apRow(b){
  const st = b.estado; let a = ''; const fn = b.nombre.split(' ')[0];
  if (st==='pendiente') a = `<button class="btn sm" data-a="ok" data-v="${b.id}">Abono recibido</button><button class="btn o sm" data-a="cash" data-v="${b.id}">Efectivo coordinado</button>`;
  if (st==='comprobante') a = `<button class="btn o sm" data-a="proof" data-v="${b.id}">Ver comprobante</button><button class="btn sm" data-a="ok" data-v="${b.id}">Abono OK</button>`;
  if (st==='confirmada') { const ends = []; for (let t=b.inicio+30; t<b.inicio+b.duracion; t+=30) ends.push(t);
    a = `<button class="btn sm" data-a="done" data-v="${b.id}">Atendida</button>${ends.length?`<select aria-label="Terminé antes" data-f="early" data-id="${b.id}" style="width:auto;min-height:40px;padding:6px 10px"><option value="">Terminé antes…</option>${ends.map(t=>`<option value="${t}">Terminé a las ${hm(t)}</option>`).join('')}</select>`:''}<button class="btn o sm" data-a="noshow" data-v="${b.id}">No asistió</button>`; }
  if (ACT.includes(st)) { const wt = st==='pendiente' ? `Hola ${fn} 💗 Recibí tu reserva de ${b.servicio_nombre} para el ${fdate(b.fecha)} a las ${hm(b.inicio)}. Para confirmarla, recuerda enviar el comprobante del abono de ${clp(b.abono)}.` : `Hola ${fn} 💗 Tu hora de ${b.servicio_nombre} quedó confirmada para el ${fdate(b.fecha)} a las ${hm(b.inicio)}. Total ${clp(b.precio)}, abono ${clp(b.abono)}: pagas ${clp(b.precio-b.abono)} en el estudio. ¡Nos vemos!`;
    a = `<a class="btn o sm" href="${esc(waLink(b.telefono, wt))}" target="_blank" rel="noopener">WhatsApp</a>` + a;
    a += `<details><summary class="btn o sm">Reagendar</summary><div>${b.reagendada?'<span class="note">Ya usó su único cambio.</span>':`<input type="date" id="rd-${b.id}" value="${b.fecha}" style="width:auto"><input type="time" step="1800" id="rt-${b.id}" value="${hm(b.inicio)}" style="width:auto"><button class="btn sm" data-a="move" data-v="${b.id}">Mover</button>`}</div></details><details><summary class="btn o sm">Cancelar</summary><div><button class="btn o sm" data-a="ccli" data-v="${b.id}">La clienta canceló</button><button class="btn o sm" data-a="cyo" data-v="${b.id}">Cancelo yo</button></div></details>`; }
  if (st==='atendida') a = b.encuesta_enviada ? '<span class="note">Encuesta enviada.</span>' : '<span class="note">La encuesta se envía 2 horas después.</span>';
  const left = pendLeft(b);
  return `<div class="ap s-${st}"><div class="t">${hm(b.inicio)}<small>hasta ${hm(b.inicio+b.duracion)}</small></div><div class="who"><b>${esc(b.nombre)}</b> <span class="st">${STL[st]}${st==='pendiente'?' · '+mmss(left):''}</span><div>${esc(b.servicio_nombre)}${b.largo!=null?' · '+LENS[b.largo][0]:''} · ${clp(b.precio)} (en estudio ${clp(b.precio-b.abono)})${b.pago_abono==='efectivo'?' · abono en efectivo':b.pago_abono==='credito'?' · abono a favor':''}</div><div>${esc(b.telefono)} · ${esc(b.email)}${b.reagendada?' · reagendada 1/1':''}</div>${b.notas?`<div>Comentario: ${esc(b.notas)}</div>`:''}${b.notas_admin?`<div class="note">${esc(b.notas_admin)}</div>`:''}${b.foto_cabello?`<div><button class="btn o sm" data-a="photo" data-v="${b.id}" style="margin-top:6px">Ver foto del cabello</button></div>`:''}</div><div class="ac">${a}</div></div>`;
}
async function upd(table, id, patch, idcol='id'){ const {error} = await sb.from(table).update(patch).eq(idcol, id); if (error) { toast(errMsg(error)); return false; } return true; }
async function resAct(id, patch, msg){ if (await upd('reservas', id, patch)) { if (msg) toast(msg); await loadPanel(); renderPanel(); } }
async function signed(path){ const {data, error} = await sb.storage.from('privado').createSignedUrl(path, 300); if (error) { toast(errMsg(error)); return null; } return data.signedUrl; }
async function upPublic(folder, blob){ const path = `${folder}/${uid()}.jpg`; const {error} = await sb.storage.from('publico').upload(path, blob, {contentType:'image/jpeg'}); if (error) throw error; return path; }
function wFile(){ const get = i => $('#'+i)?.files?.[0];
  if (wDraft.mode==='c') { const f = get('wCol'); if (f) shrink(f, 2400).then(r => { wDraft.col = r; wBuild(); }); }
  else { const fb = get('wB'), fa = get('wA'); if (fb) shrink(fb).then(r => { wDraft.b = r; wBuild(); }); if (fa) shrink(fa).then(r => { wDraft.a = r; wBuild(); }); } }
async function wBuild(){ const t = wDraft.title || 'Trabajo nuevo';
  if (wDraft.mode==='c') { if (!wDraft.col) return; if (wDraft.split!==false) { const [b,a] = await splitBlobs(wDraft.col.img); wDraft.parts = {b,a}; wDraft.prev = {title:t, b:b.url, a:a.url}; } else { wDraft.parts = {one:wDraft.col}; wDraft.prev = {title:t, one:wDraft.col.url}; } }
  else { if (!wDraft.b || !wDraft.a) { $('#wPrev').innerHTML = '<p class="note">Falta '+(wDraft.b?'la foto de después':'la foto de antes')+'.</p>'; return; } wDraft.parts = {b:wDraft.b, a:wDraft.a}; wDraft.prev = {title:t, b:wDraft.b.url, a:wDraft.a.url}; }
  renderPanel(); }
async function wPublish(){ const p = wDraft.parts; if (!p || wDraft.busy) return; wDraft.busy = true; renderPanel();
  try { const row = {titulo:wDraft.title||'Trabajo nuevo', categoria:wDraft.cat||WCATS[0], orden:Math.min(0, ...S.works.map(w=>w.orden||0))-1};
    if (p.one) row.collage = await upPublic('trabajos', p.one.blob); else { row.antes = await upPublic('trabajos', p.b.blob); row.despues = await upPublic('trabajos', p.a.blob); }
    const {error} = await sb.from('trabajos').insert(row); if (error) throw error; wDraft = {}; toast('Trabajo publicado'); await loadPublic(); renderHome(); }
  catch (err) { toast(errMsg(err)); wDraft.busy = false; }
  renderPanel(); }
const isStorage = p => p && !/^(https?:|img\/|intro\/|video\/)/.test(p);
async function delWork(id){ const w = S.works.find(x=>x.id===id); if (!w) return; const {error} = await sb.from('trabajos').delete().eq('id', id); if (error) return toast(errMsg(error)); const files = [w.raw.antes, w.raw.despues, w.raw.collage].filter(isStorage); if (files.length) await sb.storage.from('publico').remove(files); await loadPublic(); renderHome(); renderPanel(); }
async function pubSet(patch){ const {error} = await sb.from('ajustes_publicos').update(patch).eq('id',1); if (error) { toast(errMsg(error)); return; } await loadPublic(); renderHome(); }
async function privSet(patch){ const {error} = await sb.from('ajustes_privados').update(patch).eq('id',1); if (error) { toast(errMsg(error)); return; } Object.assign(P.priv, patch); toast('Guardado'); }

/* ---------- eventos ---------- */
document.addEventListener('input', e => { const t = e.target; if (t.matches('.ba input')) { t.parentElement.style.setProperty('--x', t.value+'%'); if (t.closest('#heroBA')) hHold(); } });
document.addEventListener('pointerdown', e => { if (e.target.closest('#heroBA .ba')) hHold(); });
document.addEventListener('change', async e => {
  const t = e.target, f = t.dataset.f; if (!f || !me) return;
  const s = t.dataset.id && P.allSvc.find(x=>x.id===t.dataset.id);
  const num = v => parseInt(String(v).replace(/\D/g,'')) || 0;
  if (s) { const patch = {};
    if (f==='name') patch.nombre = t.value.trim() || s.name;
    if (f==='cat') patch.categoria = t.value;
    if (f==='len') { patch.varia_largo = t.checked; if (!t.checked) { patch.precios = s.p.map(()=>s.p[0]); patch.minutos = s.d.map(()=>s.d[0]); } }
    if (f==='first') patch.primera_hora = t.checked; if (f==='photo') patch.pide_foto = t.checked; if (f==='activo') patch.activo = t.checked;
    if (f==='p' || f==='d') { const v = Math.max(f==='d'?15:0, num(t.value)), arr = [...(f==='p'?s.p:s.d)]; if (s.len) arr[+t.dataset.i] = v; else arr.fill(v); patch[f==='p'?'precios':'minutos'] = arr; }
    if (await upd('servicios', s.id, patch)) { toast('Guardado'); await Promise.all([loadPanel(), loadPublic()]); renderHome(); if (!['name','p','d'].includes(f)) renderPanel(); else { const x = P.allSvc.find(y=>y.id===s.id); Object.assign(s, x); } }
    return; }
  if (f==='early') { const b = P.res.find(x=>x.id===t.dataset.id); if (b && t.value) resAct(b.id, {duracion:+t.value - b.inicio, notas_admin:[b.notas_admin,'Terminó antes: tiempo liberado'].filter(Boolean).join(' · ')}, 'Tiempo liberado'); return; }
  if (f==='hopen' || f==='h0' || f==='h1') { const H = [...S.hours]; const i = +t.dataset.i;
    if (f==='hopen') H[i] = t.checked ? [600,1140] : null; else if (H[i]) { const [hh,mm] = t.value.split(':').map(Number); if (!isNaN(hh)) H[i] = f==='h0' ? [hh*60+mm, H[i][1]] : [H[i][0], hh*60+mm]; }
    if (H[i] && H[i][0] >= H[i][1]) { toast('La hora de cierre debe ser después de la de apertura.'); renderPanel(); return; }
    await pubSet({horario:H}); toast('Horario guardado'); renderPanel(); return; }
  const map = {abono:['abono',num], ant:['anticipacion_min',v=>num(v)*60], dmax:['dias_max',v=>Math.min(120,Math.max(1,num(v)))], plazo:['plazo_abono_min',v=>Math.max(10,num(v))], comuna:['comuna',v=>v.trim()], google:['google_url',v=>v.trim()||null], recos:['recomendaciones',v=>v], pol:['politicas',v=>v]};
  if (map[f]) { await pubSet({[map[f][0]]: map[f][1](t.value)}); toast('Guardado'); return; }
  if (f==='bank') { const bk = {...(P.priv.banco||{}), [t.dataset.k]: t.value.trim()}; await privSet({banco:bk}); return; }
  if (f==='wa') return privSet({whatsapp:t.value.trim()||null});
  if (f==='dir') return privSet({direccion:t.value.trim()||null});
  if (f==='aviso') return privSet({correo_aviso:t.value.trim()||null});
});
document.addEventListener('submit', async e => { if (e.target.id !== 'loginF') return; e.preventDefault(); $('#lErr').textContent = '';
  const {error} = await sb.auth.signInWithPassword({email:$('#lEmail').value.trim(), password:$('#lPass').value});
  if (error) { $('#lErr').textContent = 'Correo o contraseña incorrectos.'; return; }
  if (await panelAuth()) { await loadPanel(); renderPanel(); } });
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]'); if (!el) return; const a = el.dataset.a, v = el.dataset.v;
  const fb = id => P.res.find(b=>b.id===id);
  switch (a) {
  case 'scat': svcCat = v; renderHome(); break;
  case 'hgo': hi = +v; renderHero(); if (!RM) setX(100); break;
  case 'pick': { const s = svc(v); B = {step:s.len?2:3, sid:v, len:s.len?null:0, name:B.name, phone:B.phone, email:B.email}; renderBook(); break; }
  case 'len': B.len = +v; B.date = null; B.start = null; B.step = 3; renderBook(); break;
  case 'day': B.date = v; B.start = null; renderBook(); break;
  case 'slot': B.start = +v; B.step = 4; renderBook(); window.scrollTo(0,0); break;
  case 'step': B.step = +v; renderBook(); break;
  case 'pol': dlg('Políticas de reserva y abono', esc(S.pol)); break;
  case 'dclose': $('#dlg').close(); break;
  case 'copy': { const bk = MR?.banco||{}; const txt = BANK_KEYS.filter(k=>bk[k]).map(k=>`${k}: ${bk[k]}`).join('\n') + `\nMonto: ${clp(MR?.abono)}`; try { await navigator.clipboard.writeText(txt); el.textContent = 'Datos copiados'; } catch (x) { el.textContent = 'No se pudo copiar'; } break; }
  case 'star': RT.stars = +v; renderRate(); break;
  case 'rsend': sendRate(); break;
  // panel
  case 'ptab': ptab = v; renderPanel(); break;
  case 'hist': hist = v==='1'; await loadPanel(); renderPanel(); break;
  case 'reload': await Promise.all([loadPanel(), loadPublic()]); renderHome(); renderPanel(); toast('Actualizado'); break;
  case 'logout': await sb.auth.signOut(); me = null; await panelAuth(); break;
  case 'ok': resAct(v, {estado:'confirmada', pago_abono:'transferencia'}, 'Confirmada: se envía el correo a la clienta'); break;
  case 'cash': resAct(v, {estado:'confirmada', pago_abono:'efectivo'}, 'Confirmada con abono en efectivo'); break;
  case 'done': resAct(v, {estado:'atendida'}, 'Marcada como atendida'); break;
  case 'noshow': resAct(v, {estado:'noasistio', notas_admin:[fb(v)?.notas_admin,'Abono perdido'].filter(Boolean).join(' · ')}); break;
  case 'ccli': resAct(v, {estado:'cancelada', cancelada_por:'clienta'}, 'Cancelada'); break;
  case 'cyo': resAct(v, {estado:'cancelada', cancelada_por:'nicole'}, 'Cancelada: se avisa a la clienta'); break;
  case 'move': { const d = $('#rd-'+v).value, tm = $('#rt-'+v).value; if (!d || !tm) break; const [hh,mm] = tm.split(':').map(Number); resAct(v, {fecha:d, inicio:hh*60+mm}, 'Hora cambiada: se avisa a la clienta'); break; }
  case 'wrem': { const b = fb(v); if (b) setTimeout(() => resAct(v, {recordatorio_wa:true}), 300); break; }
  case 'proof': { const b = fb(v); if (!b?.comprobante) break; const u = await signed(b.comprobante); if (u) dlg('Comprobante de '+b.nombre, /\.pdf$/i.test(b.comprobante) ? `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">Abrir PDF</a>` : `<img src="${esc(u)}" alt="Comprobante">`); break; }
  case 'photo': { const b = fb(v); if (!b?.foto_cabello) break; const u = await signed(b.foto_cabello); if (u) dlg('Cabello de '+b.nombre, `<img src="${esc(u)}" alt="Foto del cabello">`); break; }
  case 'wmode': wDraft = {title:wDraft.title, cat:wDraft.cat, mode:v}; renderPanel(); break;
  case 'wpub': wPublish(); break;
  case 'wdel': if (confirmBox(el)) delWork(v); break;
  case 'wup': { const i = S.works.findIndex(w=>w.id===v); if (i>0) { const A2 = S.works[i-1], B2 = S.works[i]; await Promise.all([upd('trabajos', B2.id, {orden:(A2.orden||0)-1})]); await loadPublic(); renderHome(); renderPanel(); } break; }
  case 'eup': { const f = $('#eF').files[0]; if (!f) { toast('Elige una foto'); break; } el.disabled = true; try { const r = await shrink(f, 1800); const path = await upPublic('estudio', r.blob); const {error} = await sb.from('fotos_estudio').insert({foto:path, descripcion:$('#eD').value.trim()||null, orden:S.studio.length}); if (error) throw error; toast('Foto subida'); await loadPublic(); renderHome(); renderPanel(); } catch (x) { toast(errMsg(x)); el.disabled = false; } break; }
  case 'edel': { if (!confirmBox(el)) break; const f = S.studio.find(x=>x.id===v); const {error} = await sb.from('fotos_estudio').delete().eq('id', v); if (error) { toast(errMsg(error)); break; } if (isStorage(f?.foto)) await sb.storage.from('publico').remove([f.foto]); await loadPublic(); renderHome(); renderPanel(); break; }
  case 'sdel': if (!confirmBox(el)) break; { const {error} = await sb.from('servicios').delete().eq('id', v); if (error) toast(errMsg(error)); await Promise.all([loadPanel(), loadPublic()]); renderHome(); renderPanel(); } break;
  case 'sadd': { const {error} = await sb.from('servicios').insert({categoria:'Cabello', nombre:'Servicio nuevo', varia_largo:false, precios:[10000,10000,10000,10000], minutos:[60,60,60,60], orden:P.allSvc.length+1}); if (error) toast(errMsg(error)); await Promise.all([loadPanel(), loadPublic()]); renderHome(); renderPanel(); break; }
  case 'blk': { const k = $('#blk').value; if (k && !S.blocked.includes(k)) { await pubSet({bloqueados:[...S.blocked, k].sort()}); renderPanel(); } break; }
  case 'unblk': await pubSet({bloqueados:S.blocked.filter(k=>k!==v)}); renderPanel(); break;
  case 'rvok': case 'rvno': if (await upd('valoraciones', v, {estado:a==='rvok'?'publicada':'oculta'})) { await Promise.all([loadPanel(), loadPublic()]); renderHome(); renderPanel(); } break;
  }
});
// confirmación en dos toques (los diálogos del navegador molestan en el celular)
function confirmBox(el){ if (el.dataset.sure) return true; el.dataset.sure = '1'; const t = el.textContent; el.textContent = '¿Seguro? Toca de nuevo'; setTimeout(() => { delete el.dataset.sure; el.textContent = t; }, 3000); return false; }

/* ---------- vistas ---------- */
let routing = 0;
async function route(){
  const my = ++routing, h = location.hash.slice(1);
  const v = h==='reservar' ? 'book' : h==='panel' ? 'panel' : h==='valorar' ? 'rate' : h==='mi-reserva' ? 'mine' : 'home';
  $('#vHome').hidden = v!=='home'; $('#vBook').hidden = v!=='book'; $('#vPanel').hidden = v!=='panel'; $('#vRate').hidden = v!=='rate'; $('#vMine').hidden = v!=='mine';
  clearInterval(mPoll);
  if (v==='book') { OCC = null; renderBook(); }
  if (v==='mine') { if (!MT) MT = new URLSearchParams(location.search).get('r'); $('#mineMain').innerHTML = '<p class="note">Cargando tu reserva…</p>'; await loadMine(); if (my!==routing) return; renderMine();
    mPoll = setInterval(async () => { if (MR && ['pendiente','comprobante'].includes(MR.estado) && !mUp) { const prev = MR.estado; await loadMine(); if (MR.estado!==prev) renderMine(); } }, 20000); }
  if (v==='rate') { $('#rateBox').innerHTML = '<p class="note">Cargando…</p>'; if (!RT.data) await loadRate(); renderRate(); }
  if (v==='panel') { if (await panelAuth()) { await loadPanel(); renderPanel(); } }
  if (v==='home') { const t = h && document.getElementById(h); t ? t.scrollIntoView() : window.scrollTo(0,0); } else window.scrollTo(0,0);
}
setInterval(() => { const c = $('#cd'); if (c && !$('#vMine').hidden) { const l = mLeft(); if (l<=0) { renderMine(); } else c.textContent = mmss(l); } }, 1000);
setInterval(() => { if (!$('#vPanel').hidden && me && ptab==='agenda') { loadPanel().then(()=>{ if (!document.querySelector('#pBody details[open], #pBody select:focus, #pBody input:focus')) renderPanel(); }); } }, 60000);

/* ---------- arranque ---------- */
{const v = $('#hv'); if (v && RM) { v.removeAttribute('autoplay'); v.pause(); }}
{const d = document.documentElement, el = $('#intro'); if (d.classList.contains('intro') && el) { let done = 0; const fin = () => { if (done) return; done = 1; try { sessionStorage.setItem('nnIntro','1'); } catch (x) {} el.classList.add('out'); d.classList.add('intro-out'); rv(); setTimeout(() => { d.classList.remove('intro','intro-out'); el.remove(); }, 760); }; setTimeout(fin, 2300); el.addEventListener('click', fin); addEventListener('keydown', fin, {once:true}); } else if (el) el.remove(); }
window.addEventListener('hashchange', route);
requestAnimationFrame(hTick);
loadPublic().then(() => { renderHome(); route(); });
}
