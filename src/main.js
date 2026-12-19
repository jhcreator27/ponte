import { sb, configured } from './lib/supabase.js';
import { PLANS, CATEGORIES, PLATFORMS } from './lib/plans.mjs';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = n => '€ ' + Number(n).toLocaleString('it-IT', { maximumFractionDigits: 2 });
const COL = ['#0a5fe0', '#e08a00', '#0b1d48', '#2f7d5b', '#6b3dbd', '#d6342a', '#0d7680', '#6b4b16'];
const ini = s => String(s || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const color = c => COL[Math.max(0, CATEGORIES.indexOf(c))];
const fmtF = n => n >= 1000 ? (n / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + 'k' : String(n);
const today = (add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const daysLeft = d => Math.ceil((new Date(String(d).slice(0, 10) + 'T23:59') - new Date()) / 864e5);

const FEATURES = {
  brand: { free: ['1 proposta attiva', 'Fino a 10 candidature visibili', 'Ricerca creator'], business: ['10 proposte attive', 'Candidature illimitate', 'Messaggi diretti ai creator', 'Statistiche delle campagne'], agency: ['Proposte illimitate', 'Candidature illimitate', 'Messaggi diretti', 'Supporto dedicato'] },
  creator: { free: ['5 candidature al mese', 'Profilo pubblico', 'Messaggi con le aziende a cui ti candidi'], premium: ['Candidature illimitate', 'Badge Premium', 'Primo nei risultati di ricerca'], prostudio: ['Tutto di Premium', 'Candidature illimitate', 'Badge Premium'] },
};
const HOT = { business: 1, premium: 1 };

let S = { me: null, cfg: { payments: false }, cat1: '', cat2: '', q: '', yr: false, pp: 'brand' };

// ---------- utilità UI ----------
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._x); t._x = setTimeout(() => t.classList.remove('on'), 3200); }
function dlg(html) { $('dlgc').innerHTML = html; if (!$('dlg').open) $('dlg').showModal(); return $('dlgc'); }
const closeDlg = () => $('dlg').close();
$('dlg').addEventListener('click', e => { if (e.target === $('dlg') || e.target.closest('[data-close]')) closeDlg(); });

// errori di Supabase/Postgres → messaggio per l'utente; "UPGRADE:" apre l'invito a cambiare piano
function wrap(error) {
  const e = new Error(String(error?.message || 'Qualcosa è andato storto').replace(/^UPGRADE:/, ''));
  if (/^UPGRADE:/.test(error?.message || '')) e.upgrade = true;
  if (error?.code === '23505') e.message = 'Hai già inviato questa candidatura';
  if (error?.code === '42501') e.message = 'Accedi e completa il profilo per continuare';
  return e;
}
async function rpc(fn, args) {
  if (!sb) throw new Error('Il servizio non è ancora configurato');
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw wrap(error);
  return data;
}
async function q(promise) { const { data, error } = await promise; if (error) throw wrap(error); return data; }
async function edge(fn, body) {
  const { data, error } = await sb.functions.invoke(fn, { body });
  if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch { } throw new Error(m); }
  return data;
}
const uidNow = () => S.me?.user?.id;

function handleErr(e) {
  if (e.status === 401) return openAuth('login');
  if (e.needProfile) return openProfile();
  if (e.upgrade) return dlg(`<h3>Passa a un piano superiore</h3><p>${esc(e.message)}.</p><div class="row"><a class="btn" href="#piani" data-close>Vedi i piani</a><button class="ghost" data-close>Più tardi</button></div>`);
  toast(e.message);
}

// ---------- account ----------
function openAuth(mode = 'login') {
  if (!configured) return toast('Il servizio non è ancora configurato');
  const signupMode = mode === 'signup';
  const c = dlg(`<h3>${signupMode ? 'Crea il tuo account' : mode === 'forgot' ? 'Recupera la password' : 'Accedi a PONTE'}</h3>
    <form id="aform" class="dlg" style="padding:0" novalidate>
      ${signupMode ? '<label>Nome e cognome<input id="a-name" autocomplete="name" required maxlength="60"></label>' : ''}
      <label>Email<input id="a-email" type="email" autocomplete="email" required></label>
      ${mode !== 'forgot' ? `<label>Password<input id="a-pass" type="password" autocomplete="${signupMode ? 'new-password' : 'current-password'}" required minlength="8"></label>` : ''}
      <span class="err" id="a-err" role="alert"></span>
      <button class="btn">${signupMode ? 'Registrati' : mode === 'forgot' ? 'Invia link di recupero' : 'Accedi'}</button>
    </form>
    <div class="row" style="justify-content:space-between">
      ${signupMode ? '<button class="link" data-mode="login">Hai già un account? Accedi</button>' : '<button class="link" data-mode="signup">Non hai un account? Registrati</button>'}
      ${mode === 'login' ? '<button class="link" data-mode="forgot">Password dimenticata?</button>' : ''}
    </div>`);
  c.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => openAuth(b.dataset.mode));
  $('aform').onsubmit = async ev => {
    ev.preventDefault();
    const email = $('a-email').value.trim(), pass = $('a-pass')?.value || '', err = $('a-err');
    if (!/^\S+@\S+\.\S+$/.test(email)) return err.textContent = 'Inserisci un’email valida';
    if (mode !== 'forgot' && pass.length < 8) return err.textContent = 'La password deve avere almeno 8 caratteri';
    const btn = ev.submitter || $('aform').querySelector('button'); btn.disabled = true; err.textContent = '';
    try {
      const redirectTo = location.origin + location.pathname;
      if (mode === 'forgot') { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo }); if (error) throw error; dlg('<h3>Controlla la tua email</h3><p>Se l’indirizzo è registrato, riceverai un link per scegliere una nuova password.</p><button class="btn" data-close>Ok</button>'); return; }
      if (signupMode) {
        const name = $('a-name').value.trim();
        if (!name) { err.textContent = 'Inserisci il tuo nome'; btn.disabled = false; return; }
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { data: { full_name: name }, emailRedirectTo: redirectTo } });
        if (error) throw error;
        if (!data.session) { dlg(`<h3>Conferma la tua email</h3><p>Ti abbiamo mandato un link a <b>${esc(email)}</b>. Aprilo per attivare l’account, poi accedi.</p><button class="btn" data-close>Ok</button>`); return; }
      } else { const { error } = await sb.auth.signInWithPassword({ email, password: pass }); if (error) throw error; }
      closeDlg(); await loadMe(); if (!S.me?.profile) openProfile();
    } catch (e) {
      const m = String(e?.message || '');
      err.textContent = /429|rate/i.test(m) ? 'Troppe richieste: aspetta qualche minuto e controlla la posta.'
        : /invalid|credentials|password/i.test(m) ? 'Email o password non corrette.'
        : /already|registered|exists/i.test(m) ? 'Esiste già un account con questa email.'
        : /not confirmed|confirm/i.test(m) ? 'Conferma prima la tua email dal link ricevuto.'
        : /weak|short/i.test(m) ? 'Password troppo debole: usa almeno 8 caratteri con lettere e numeri.'
        : 'Non è stato possibile completare l’operazione. Riprova.';
      btn.disabled = false;
    }
  };
}

function openProfile() {
  const p = S.me?.profile, first = !p;
  const opt = (list, v) => list.map(x => `<option${x === v ? ' selected' : ''}>${x}</option>`).join('');
  const c = dlg(`<h3>${first ? 'Completa il tuo profilo' : 'Modifica profilo'}</h3>
    <form id="prof" class="dlg" style="padding:0" novalidate>
      ${first ? `<div class="seg" role="radiogroup" aria-label="Sei un"><button type="button" id="ro-brand" aria-pressed="true">Sono un’azienda</button><button type="button" id="ro-creator" aria-pressed="false">Sono un creator</button></div>` : ''}
      <label>Il tuo nome<input id="p-name" maxlength="60" value="${esc(p?.name || '')}"></label>
      <label data-r="brand">Nome azienda<input id="p-company" maxlength="60" value="${esc(p?.company || '')}"></label>
      <label data-r="creator">Handle principale<input id="p-handle" maxlength="40" placeholder="@iltuonome" value="${esc(p?.handle || '')}"></label>
      <label>Città<input id="p-city" maxlength="40" value="${esc(p?.city || '')}"></label>
      <div data-r="creator" class="row" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <label>Categoria<select id="p-cat">${opt(CATEGORIES, p?.category)}</select></label>
        <label>Piattaforma<select id="p-plat">${opt(PLATFORMS, p?.platform)}</select></label>
        <label>Follower<input id="p-fo" type="number" min="0" value="${p?.followers || ''}"></label>
        <label>Engagement %<input id="p-er" type="number" min="0" max="100" step="0.1" value="${p?.engagement || ''}"></label>
        <label>Prezzo da (€ a contenuto)<input id="p-pr" type="number" min="0" step="10" value="${p?.price_from || ''}"></label>
      </div>
      <label>Bio<textarea id="p-bio" rows="3" maxlength="300">${esc(p?.bio || '')}</textarea></label>
      <span class="err" id="p-err" role="alert"></span>
      <button class="btn">Salva profilo</button>
    </form>`);
  let role = p?.role || 'brand';
  const show = () => c.querySelectorAll('[data-r]').forEach(el => el.hidden = el.dataset.r !== role);
  if (first) ['brand', 'creator'].forEach(r => $('ro-' + r).onclick = () => { role = r; $('ro-brand').setAttribute('aria-pressed', r === 'brand'); $('ro-creator').setAttribute('aria-pressed', r === 'creator'); show(); });
  show();
  $('prof').onsubmit = async ev => {
    ev.preventDefault();
    try {
      const t = id => $(id).value.trim(), creator = role === 'creator';
      if (!t('p-name')) throw new Error('Inserisci il tuo nome');
      if (role === 'brand' && !t('p-company')) throw new Error('Inserisci il nome dell’azienda');
      const row = { name: t('p-name'), company: role === 'brand' ? t('p-company') : null, handle: t('p-handle') || null, city: t('p-city') || null,
        category: creator ? $('p-cat').value : null, platform: creator ? $('p-plat').value : null,
        followers: creator ? Math.max(0, Math.round(Number($('p-fo').value) || 0)) : 0, engagement: creator ? Math.min(100, Math.max(0, Number($('p-er').value) || 0)) : 0,
        price_from: creator ? Math.max(0, Math.round(Number($('p-pr').value) || 0)) : 0, bio: t('p-bio') };
      await q(first ? sb.from('profiles').insert({ id: uidNow(), role, ...row }) : sb.from('profiles').update(row).eq('id', uidNow()));
      closeDlg(); toast('Profilo salvato'); await loadMe(); refresh();
    } catch (e) { $('p-err').textContent = e.message; }
  };
}

function renderAcct() {
  const me = S.me, p = me?.profile;
  $('acct').innerHTML = me?.user
    ? `<span class="note" style="color:#cfdbff">${esc(p ? (p.company || p.name) : me.user.email)}</span><button class="ghost" id="btn-logout">Esci</button>`
    : `<button class="ghost" id="btn-signup">Registrati</button><button class="btn" id="btn-login">Accedi</button>`;
  $('btn-logout') && ($('btn-logout').onclick = async () => { try { await sb.auth.signOut(); } catch { } S.me = null; renderAcct(); refresh(); location.hash = 'proposte'; });
  $('btn-login') && ($('btn-login').onclick = () => openAuth('login'));
  $('btn-signup') && ($('btn-signup').onclick = () => openAuth('signup'));
  $('nav-pub').hidden = p?.role !== 'brand';
  $('nav-act').hidden = !p; $('nav-msg').hidden = !p; $('nav-admin').hidden = !me?.usage?.admin;
}

const PLAN_NAME = (role, plan, status) => PLANS[role]?.[status === 'active' || status === 'trialing' ? plan : 'free']?.name || PLANS[role].free.name;
async function loadMe() {
  S.me = null;
  try {
    const { data: { session } } = sb ? await sb.auth.getSession() : { data: {} };
    if (session) {
      const user = session.user;
      const profile = await q(sb.from('profiles').select('*').eq('id', user.id).maybeSingle());
      const usage = profile ? await rpc('my_usage') : null;
      S.me = { user, profile: profile && { ...profile, user_id: profile.id, planName: PLAN_NAME(profile.role, profile.plan, profile.plan_status), hasBilling: usage?.has_billing }, usage };
    }
  } catch { /* non collegato */ }
  if (S.me?.profile) S.pp = S.me.profile.role;
  renderAcct();
}

// ---------- bacheca ----------
function chips(el, key, cb) {
  $(el).innerHTML = ['', ...CATEGORIES].map(c => `<button class="chip" data-c="${c}" aria-pressed="${S[key] === c}">${c || 'Tutte'}</button>`).join('');
  $(el).onclick = e => { const b = e.target.closest('[data-c]'); if (b) { S[key] = b.dataset.c; chips(el, key, cb); cb(); } };
}

async function loadStats() {
  try { const s = await rpc('stats'); $('s-prop').textContent = s.proposals; $('s-cre').textContent = s.creators; $('s-bud').textContent = eur(s.budget); } catch { }
}

async function loadProposals() {
  const el = $('plist');
  try {
    const [proposals, ads] = await Promise.all([
      rpc('list_proposals', { p_cat: S.cat1 || null, p_plat: $('plat1').value || null, p_q: S.q || null, p_sort: $('sort').value }),
      q(sb.from('ads').select('id,title,body,link,label').order('created_at', { ascending: false }).limit(5))]);
    const role = S.me?.profile?.role;
    const cards = proposals.map(p => {
      const dl = daysLeft(p.deadline), mine = p.brand_user_id && S.me?.profile?.user_id === p.brand_user_id;
      return `<article class="card${p.featured ? ' feat' : ''}">
        <div class="row" style="justify-content:space-between"><div class="brand"><span class="av" style="background:${color(p.category)}">${esc(ini(p.brand))}</span>${esc(p.brand)}</div>${p.featured ? '<span class="tag pro">In evidenza</span>' : ''}</div>
        <h3>${esc(p.title)}</h3><p>${esc(p.description)}</p>
        <div class="row"><span class="tag">${esc(p.category)}</span><span class="tag">${esc(p.platform)}</span><span class="tag">${esc(p.city)}</span></div>
        <div class="row" style="justify-content:space-between"><span class="money">${eur(p.budget)}</span><span class="note">${dl <= 0 ? 'Scade oggi' : 'Scade tra ' + dl + ' g'} · ${p.applicants} candidati</span></div>
        <div class="act">${mine ? `<button class="ghost" data-apps="${p.id}">Vedi candidati</button>` : role === 'brand' ? '' : `<button class="btn" data-apply="${p.id}" data-title="${esc(p.title)}" data-budget="${p.budget}">Candidati</button>`}
          <button class="link" data-report="proposal" data-target="${p.id}">Segnala</button></div>
      </article>`;
    });
    ads.forEach((a, i) => { const at = Math.min(cards.length, 3 + i * 5); cards.splice(at, 0, `<article class="card ad"><span class="tag pro" style="align-self:start">Annuncio</span><h3>${esc(a.title)}</h3><p>${esc(a.body)}</p><div class="act"><a class="btn" href="${esc(a.link)}" target="_blank" rel="noopener sponsored">${esc(a.label)}</a></div></article>`); });
    el.innerHTML = proposals.length ? cards.join('') : `<div class="empty">${S.q || S.cat1 || $('plat1').value ? 'Nessuna proposta con questi filtri.' : 'Ancora nessuna proposta aperta.'}${role !== 'creator' ? ' <a href="#pubblica">Pubblica la prima</a>.' : ''}</div>`;
  } catch (e) { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

async function loadCreators() {
  const el = $('clist');
  try {
    const list = await rpc('list_creators', { p_cat: S.cat2 || null, p_plat: $('plat2').value || null, p_q: S.q || null });
    el.innerHTML = list.length ? list.map(c => `<article class="card${c.premium ? ' feat' : ''}">
      <div class="row" style="justify-content:space-between"><div class="brand"><span class="av" style="background:${color(c.category)};border-radius:50%">${esc(ini(c.name))}</span><div>${esc(c.name)}<div class="note">${esc([c.handle, c.city].filter(Boolean).join(' · '))}</div></div></div>${c.premium ? '<span class="tag pro">Premium</span>' : ''}</div>
      <p>${esc(c.bio)}</p>
      <div class="row"><span class="tag">${esc(c.category)}</span><span class="tag">${esc(c.platform)}</span></div>
      <div class="row" style="gap:18px"><div><b style="font-size:20px">${fmtF(c.followers)}</b><div class="note">follower</div></div><div><b style="font-size:20px">${String(c.engagement).replace('.', ',')}%</b><div class="note">engagement</div></div>${c.price_from ? `<div><b style="font-size:20px">da ${eur(c.price_from)}</b><div class="note">a contenuto</div></div>` : ''}</div>
      <div class="act">${S.me?.profile?.role !== 'creator' ? `<button class="btn" data-msg="${esc(c.id)}" data-name="${esc(c.name)}">Proponi collaborazione</button>` : ''}<button class="link" data-report="profile" data-target="${esc(c.id)}">Segnala</button></div></article>`).join('')
      : `<div class="empty">${S.q || S.cat2 || $('plat2').value ? 'Nessun creator con questi filtri.' : 'Ancora nessun creator iscritto.'}</div>`;
  } catch (e) { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

function applyDialog(id, title, budget) {
  if (!S.me?.user) return openAuth('signup');
  if (!S.me.profile) return openProfile();
  dlg(`<h3>Candidati: ${esc(title)}</h3><p class="note">Budget ${eur(budget)}</p>
    <form id="apf" class="dlg" style="padding:0" novalidate><label>Il tuo compenso (€)<input id="ap-fee" type="number" min="0" step="10" value="${Math.max(50, Math.round(budget / 3 / 50) * 50)}"></label>
    <label>Messaggio all’azienda<textarea id="ap-msg" rows="5" maxlength="1000" placeholder="Perché sei adatto, idee di contenuto, link a lavori simili…"></textarea></label>
    <span class="err" id="ap-err" role="alert"></span>
    <div class="row"><button class="btn">Invia candidatura</button><button type="button" class="ghost" data-close>Annulla</button></div></form>`);
  $('apf').onsubmit = async ev => {
    ev.preventDefault();
    if (!$('ap-msg').value.trim()) return $('ap-err').textContent = 'Scrivi un messaggio all’azienda';
    try { await q(sb.from('applications').insert({ proposal_id: Number(id), creator_id: uidNow(), fee: Math.max(0, Math.round(Number($('ap-fee').value) || 0)), message: $('ap-msg').value.trim() })); closeDlg(); toast('Candidatura inviata'); loadProposals(); loadMe(); }
    catch (e) { if (e.upgrade || e.status === 401 || e.needProfile) handleErr(e); else $('ap-err').textContent = e.message; }
  };
}

async function appsDialog(id) {
  try {
    const r = await rpc('proposal_applications', { p_id: Number(id) });
    const c = dlg(`<h3>Candidati (${r.total})</h3>
      ${r.applications.map(a => `<div class="li"><div style="flex:1"><b>${esc(a.name)}</b> ${a.premium ? '<span class="tag pro">Premium</span>' : ''}
        <div class="note">${esc([a.handle, a.platform, fmtF(a.followers) + ' follower'].filter(Boolean).join(' · '))} · chiede ${eur(a.fee)}</div><p style="margin:6px 0 0;white-space:pre-line">${esc(a.message)}</p></div>
        <div class="row"><span class="st ${a.status}">${{ pending: 'Da valutare', accepted: 'Accettata', rejected: 'Rifiutata' }[a.status]}</span>
        <button class="btn" data-st="accepted" data-id="${a.id}">Accetta</button><button class="ghost" data-st="rejected" data-id="${a.id}">Rifiuta</button>
        <button class="ghost" data-msg="${esc(a.creator_id)}" data-name="${esc(a.name)}">Scrivi</button></div></div>`).join('') || '<p>Ancora nessuna candidatura.</p>'}
      ${r.hidden_by_plan ? `<p class="note">Altre ${r.hidden_by_plan} candidature sono visibili con il piano Business. <a href="#piani" data-close>Vedi i piani</a></p>` : ''}
      <button class="ghost" data-close>Chiudi</button>`);
    c.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => { try { await rpc('set_application_status', { p_id: Number(b.dataset.id), p_status: b.dataset.st }); toast('Stato aggiornato'); appsDialog(id); } catch (e) { handleErr(e); } });
  } catch (e) { handleErr(e); }
}

function msgDialog(to, name) {
  if (!S.me?.user) return openAuth('signup');
  if (!S.me.profile) return openProfile();
  dlg(`<h3>Messaggio a ${esc(name)}</h3><form id="mf" class="dlg" style="padding:0" novalidate><label>Testo<textarea id="m-body" rows="5" maxlength="1000"></textarea></label><span class="err" id="m-err" role="alert"></span><div class="row"><button class="btn">Invia</button><button type="button" class="ghost" data-close>Annulla</button></div></form>`);
  $('mf').onsubmit = async ev => {
    ev.preventDefault();
    if (!$('m-body').value.trim()) return $('m-err').textContent = 'Scrivi un messaggio';
    try { await q(sb.from('messages').insert({ from_id: uidNow(), to_id: to, body: $('m-body').value.trim() })); closeDlg(); toast('Messaggio inviato'); if (location.hash === '#messaggi') loadMessages(); }
    catch (e) { if (e.upgrade || e.status === 401) handleErr(e); else $('m-err').textContent = e.message; }
  };
}

function reportDialog(kind, target) {
  if (!S.me?.user) return openAuth('login');
  dlg(`<h3>Segnala</h3><form id="rf" class="dlg" style="padding:0"><label>Motivo<textarea id="r-why" rows="3" maxlength="300" required></textarea></label><div class="row"><button class="btn">Invia segnalazione</button><button type="button" class="ghost" data-close>Annulla</button></div></form>`);
  $('rf').onsubmit = async ev => { ev.preventDefault(); try { await q(sb.from('reports').insert({ reporter: uidNow(), kind, target: String(target), reason: $('r-why').value.trim() })); closeDlg(); toast('Grazie, controlleremo'); } catch (e) { handleErr(e); } };
}

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.apply) applyDialog(d.apply, d.title, Number(d.budget));
  else if (d.apps) appsDialog(d.apps);
  else if (d.msg) msgDialog(d.msg, d.name);
  else if (d.report) reportDialog(d.report, d.target);
});

// ---------- pubblica ----------
$('f-cat').innerHTML = CATEGORIES.map(c => `<option>${c}</option>`).join('');
$('f-plat').innerHTML = PLATFORMS.map(c => `<option>${c}</option>`).join('');
['plat1', 'plat2'].forEach(id => $(id).innerHTML = '<option value="">Tutte le piattaforme</option>' + PLATFORMS.map(c => `<option>${c}</option>`).join(''));
$('f-dead').value = today(14); $('f-dead').min = today(0);
$('pform').onsubmit = async e => {
  e.preventDefault();
  const v = id => $(id).value.trim();
  if (!v('f-title') || !v('f-desc') || Number(v('f-bud')) < 50 || !v('f-dead')) return $('f-err').textContent = 'Compila titolo, descrizione, budget (minimo € 50) e scadenza.';
  $('f-err').textContent = '';
  try {
    if (!S.me?.user) return openAuth('login');
    if (!S.me.profile) return openProfile();
    await q(sb.from('proposals').insert({ brand_id: uidNow(), title: v('f-title'), description: v('f-desc'), category: $('f-cat').value, platform: $('f-plat').value, budget: Math.round(Number(v('f-bud'))), deadline: v('f-dead'), city: v('f-city') || 'Remoto' }));
    $('pform').reset(); $('f-dead').value = today(14); toast('Proposta pubblicata'); location.hash = 'proposte'; loadStats(); loadProposals(); loadMe();
  } catch (err) { if (err.upgrade || err.status === 401 || err.needProfile) handleErr(err); else $('f-err').textContent = err.message; }
};

// ---------- attività ----------
const ST = { pending: 'In valutazione', accepted: 'Accettata', rejected: 'Non selezionata' };
async function loadActivity() {
  const p = S.me?.profile; if (!p) return;
  try {
    const list = await rpc('my_activity'), r = { proposals: list, applications: list };
    if (p.role === 'brand') {
      $('act1-t').textContent = 'Le mie proposte';
      $('act1').innerHTML = r.proposals.length ? r.proposals.map(x => `<div class="li"><div><b>${esc(x.title)}</b><div class="note">${eur(x.budget)} · ${x.applicants} candidati${x.featured ? ' · in evidenza' : ''}</div></div>
        <div class="row">${x.status === 'open' ? `<button class="ghost" data-apps="${x.id}">Candidati</button>${S.cfg.payments ? `<button class="ghost" data-feat="${x.id}">In evidenza € 19</button>` : ''}<button class="ghost" data-closep="${x.id}">Chiudi</button>` : '<span class="st closed">Chiusa</span>'}</div></div>`).join('')
        : '<p class="note">Non hai ancora pubblicato proposte. <a href="#pubblica">Pubblica la prima</a>.</p>';
    } else {
      $('act1-t').textContent = 'Candidature inviate';
      $('act1').innerHTML = r.applications.length ? r.applications.map(a => `<div class="li"><div><b>${esc(a.title)}</b><div class="note">${esc(a.brand)} · compenso ${eur(a.fee)}</div></div><span class="st ${a.status}">${ST[a.status]}</span></div>`).join('')
        : '<p class="note">Non hai ancora inviato candidature. <a href="#proposte">Guarda le proposte</a>.</p>';
    }
    const u = S.me.usage, inf = u.limit === null || u.limit > 1e9;
    $('act2').innerHTML = `<div class="li"><div><b>${esc(p.planName)}</b>${p.plan_status !== 'active' && p.plan !== 'free' ? `<div class="err">Pagamento non riuscito: aggiorna il metodo di pagamento</div>` : ''}</div><a class="tag pro" href="#piani" style="text-decoration:none">Cambia piano</a></div>
      <div class="li"><div>${p.role === 'creator' ? 'Candidature questo mese' : 'Proposte attive'}</div><b>${u.used} / ${inf ? '∞' : u.limit}</b></div>
      <div class="bar"><div style="width:${inf ? 8 : Math.min(100, u.used / u.limit * 100)}%"></div></div>
      ${p.hasBilling ? '<div class="li"><span>Fatture, metodo di pagamento e disdetta</span><button class="ghost" id="btn-portal">Gestisci abbonamento</button></div>' : ''}`;
    $('btn-portal') && ($('btn-portal').onclick = async () => { try { location.href = (await edge('portal')).url; } catch (e) { handleErr(e); } });
    $('act1').querySelectorAll('[data-closep]').forEach(b => b.onclick = async () => { try { await q(sb.from('proposals').update({ status: 'closed' }).eq('id', Number(b.dataset.closep))); toast('Proposta chiusa'); await loadMe(); loadActivity(); loadProposals(); loadStats(); } catch (e) { handleErr(e); } });
    $('act1').querySelectorAll('[data-feat]').forEach(b => b.onclick = () => checkout({ featured: Number(b.dataset.feat) }));
  } catch (e) { handleErr(e); }
}

async function checkout(body) {
  if (!S.me?.user) return openAuth('signup');
  if (!S.me.profile) return openProfile();
  try { location.href = (await edge('checkout', body)).url; } catch (e) { handleErr(e); }
}

// ---------- messaggi ----------
async function loadMessages() {
  try {
    const me = uidNow(), messages = await rpc('my_messages');
    const threads = new Map();
    for (const m of messages) { const other = m.from_id === me ? m.to_id : m.from_id; if (!threads.has(other)) threads.set(other, { name: m.from_id === me ? m.to_name : m.from_name, list: [] }); threads.get(other).list.push(m); }
    $('mlist').innerHTML = threads.size ? [...threads].map(([id, t]) => `<div class="li" style="display:block"><div class="row" style="justify-content:space-between"><b>${esc(t.name)}</b><button class="ghost" data-msg="${esc(id)}" data-name="${esc(t.name)}">Rispondi</button></div>
      ${t.list.slice(0, 6).reverse().map(m => `<p style="margin:8px 0;${m.from_id === me ? 'text-align:right' : ''}"><span class="note">${m.from_id === me ? 'Tu' : esc(t.name)} · ${new Date(m.created_at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}</span><br><span style="white-space:pre-line">${esc(m.body)}</span></p>`).join('')}</div>`).join('')
      : '<p class="note">Nessun messaggio. Le conversazioni con aziende e creator compaiono qui.</p>';
  } catch (e) { handleErr(e); }
}

// ---------- piani ----------
function renderPlans() {
  $('b-m').setAttribute('aria-pressed', !S.yr); $('b-y').setAttribute('aria-pressed', S.yr);
  $('pp-brand').setAttribute('aria-pressed', S.pp === 'brand'); $('pp-creator').setAttribute('aria-pressed', S.pp === 'creator');
  const mine = S.me?.profile, curr = mine?.role === S.pp ? (mine.plan_status === 'active' ? mine.plan : 'free') : null;
  $('plans').innerHTML = Object.entries(PLANS[S.pp]).map(([k, p]) => {
    const price = S.yr ? p.m * 0.8 : p.m, cur = curr === k;
    const label = cur ? 'Piano attuale' : !p.m ? 'Inizia gratis' : S.cfg.payments ? 'Attiva ' + p.name : 'Pagamenti in arrivo';
    return `<div class="plan${HOT[k] ? ' hot' : ''}"><div class="row" style="justify-content:space-between"><h3 style="font-size:22px">${p.name}</h3>${HOT[k] ? '<span class="tag pro">Più scelto</span>' : ''}</div>
      <div class="p">${p.m ? eur(price.toFixed(2)) + ' <small>/mese</small>' : 'Gratis'}</div>
      ${p.m && S.yr ? `<span class="note" style="color:inherit;opacity:.8">${eur((price * 12).toFixed(2))} all’anno</span>` : ''}
      <ul>${FEATURES[S.pp][k].map(f => `<li>${f}</li>`).join('')}</ul>
      <button class="${HOT[k] ? 'btn' : 'ghost'}" data-plan="${k}" ${cur || (p.m && !S.cfg.payments) ? 'disabled' : ''}>${label}</button></div>`;
  }).join('');
}
$('plans').onclick = e => {
  const b = e.target.closest('[data-plan]'); if (!b) return;
  const k = b.dataset.plan;
  if (k === 'free') return S.me?.user ? (location.hash = 'attivita') : openAuth('signup');
  if (S.me?.profile && S.me.profile.role !== S.pp) return toast(`Questo piano è per ${S.pp === 'brand' ? 'le aziende' : 'i creator'}`);
  if (S.me?.profile?.hasBilling && S.me.profile.plan !== 'free') return edge('portal').then(r => location.href = r.url).catch(handleErr);
  checkout({ plan: k, period: S.yr ? 'year' : 'month' });
};
$('b-m').onclick = () => { S.yr = false; renderPlans(); }; $('b-y').onclick = () => { S.yr = true; renderPlans(); };
$('pp-brand').onclick = () => { S.pp = 'brand'; renderPlans(); }; $('pp-creator').onclick = () => { S.pp = 'creator'; renderPlans(); };

// ---------- admin ----------
async function loadAdmin() {
  try {
    const o = await rpc('admin_overview'), r = { stats: o, subs: o.subs, ads: o.ads, reports: o.reports };
    const PN = { brand: PLANS.brand, creator: PLANS.creator };
    $('admin').innerHTML = `<div class="kpis"><div><b>${r.stats.brands}</b>aziende</div><div><b>${r.stats.creators}</b>creator</div><div><b>${r.stats.open_proposals}</b>proposte aperte</div><div><b>${r.stats.applications}</b>candidature</div>
      ${r.subs.map(s => `<div><b>${s.n}</b>${esc(PN[s.role]?.[s.plan]?.name || s.plan)}</div>`).join('')}</div>
      <div class="two"><div class="box"><h3>Annunci sponsorizzati</h3>
        <form id="adf" class="dlg" style="padding:0"><label>Titolo<input id="ad-t" maxlength="80"></label><label>Testo<input id="ad-b" maxlength="200"></label><label>Link (https://…)<input id="ad-l" type="url"></label><label>Testo pulsante<input id="ad-x" maxlength="30" value="Scopri"></label><button class="btn">Aggiungi annuncio</button></form>
        ${r.ads.map(a => `<div class="li"><div><b>${esc(a.title)}</b><div class="note">${esc(a.link)}</div></div><button class="ghost" data-adt="${a.id}">${a.active ? 'Disattiva' : 'Attiva'}</button></div>`).join('')}</div>
      <div class="box"><h3>Segnalazioni</h3>${r.reports.map(x => `<div class="li"><div><b>${x.kind === 'proposal' ? 'Proposta' : 'Profilo'} ${esc(x.target)}</b><div class="note">${esc(x.reason)}</div></div><button class="ghost" data-hide="${esc(x.kind)}" data-target="${esc(x.target)}">Nascondi</button></div>`).join('') || '<p class="note">Nessuna segnalazione.</p>'}</div></div>`;
    $('adf').onsubmit = async ev => { ev.preventDefault(); try { await rpc('admin_add_ad', { p_title: $('ad-t').value.trim(), p_body: $('ad-b').value.trim(), p_link: $('ad-l').value.trim(), p_label: $('ad-x').value });  toast('Annuncio aggiunto'); loadAdmin(); } catch (e) { handleErr(e); } };
    $('admin').querySelectorAll('[data-adt]').forEach(b => b.onclick = async () => { await rpc('admin_toggle_ad', { p_id: Number(b.dataset.adt) }).catch(handleErr); loadAdmin(); });
    $('admin').querySelectorAll('[data-hide]').forEach(b => b.onclick = async () => { await rpc('admin_hide', { p_kind: b.dataset.hide, p_target: b.dataset.target }).catch(handleErr); toast('Nascosto'); });
  } catch (e) { $('admin').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

// ---------- navigazione ----------
const VIEWS = ['proposte', 'creator', 'pubblica', 'attivita', 'messaggi', 'piani', 'admin', 'termini', 'privacy', 'cookie'];
const PRIVATE = { pubblica: 1, attivita: 1, messaggi: 1, admin: 1 };
function route() {
  const [h, query] = (location.hash || '#proposte').slice(1).split('?');
  const v = VIEWS.includes(h) ? h : 'proposte';
  if (PRIVATE[v] && !S.me?.user) { openAuth('login'); }
  else if (PRIVATE[v] && !S.me?.profile) { openProfile(); }
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  document.querySelectorAll('nav a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + v));
  $('hero').hidden = !['proposte', 'creator'].includes(v);
  if (v === 'attivita') { loadActivity(); if (query?.includes('ok=')) toast('Pagamento ricevuto: l’attivazione può richiedere qualche secondo'); }
  if (v === 'messaggi') loadMessages();
  if (v === 'piani') renderPlans();
  if (v === 'admin') loadAdmin();
}
function refresh() { if (configured) { loadStats(); loadProposals(); loadCreators(); } renderPlans(); route(); }

$('qform').onsubmit = e => { e.preventDefault(); S.q = $('q').value.trim(); loadProposals(); loadCreators(); if (!['#proposte', '#creator'].includes(location.hash)) location.hash = 'proposte'; };
$('sort').onchange = loadProposals; $('plat1').onchange = loadProposals; $('plat2').onchange = loadCreators;
$('btn-profile').onclick = openProfile;
chips('fcat1', 'cat1', loadProposals); chips('fcat2', 'cat2', loadCreators);
addEventListener('hashchange', route);

function askNewPassword() {
  dlg(`<h3>Scegli una nuova password</h3><form id="rp" class="dlg" style="padding:0"><label>Nuova password<input id="rp-p" type="password" autocomplete="new-password" minlength="8" required></label><span class="err" id="rp-e" role="alert"></span><button class="btn">Salva password</button></form>`);
  $('rp').onsubmit = async ev => { ev.preventDefault(); if ($('rp-p').value.length < 8) return $('rp-e').textContent = 'Almeno 8 caratteri'; const { error } = await sb.auth.updateUser({ password: $('rp-p').value }); if (error) $('rp-e').textContent = 'Non è stato possibile salvarla, riprova'; else { closeDlg(); toast('Password aggiornata'); } };
}

(async () => {
  S.cfg = { payments: import.meta.env.VITE_PAYMENTS === 'on' };
  if (!configured) { renderAcct(); refresh(); $('plist').innerHTML = $('clist').innerHTML = '<div class="empty">Il servizio non è ancora configurato.</div>'; return; }
  sb.auth.onAuthStateChange((ev) => {
    if (ev === 'PASSWORD_RECOVERY') askNewPassword();
    if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') setTimeout(async () => { await loadMe(); refresh(); if (S.me?.user && !S.me.profile) openProfile(); }, 0);
  });
  await loadMe(); // legge anche i token dei link di conferma email e recupero password
  // quei link tornano con i token nell'hash: una volta letti, torna alla bacheca
  if (/access_token|error_description/.test(location.hash)) { if (/error_description/.test(location.hash)) toast('Il link è scaduto o non è valido'); history.replaceState(null, '', location.pathname + '#proposte'); }
  refresh();
  if (S.me?.user && !S.me.profile) openProfile();
})();
