// PONTE: accesso con Google e dati su Firebase (Firestore). Il sito è statico su GitHub Pages.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, collection, query, where, getDocs, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

const ROLES = ['Creator', 'Fotografo', 'Videomaker', 'Grafico', 'Copywriter', 'Social media manager', 'Altro'];
const SECTORS = ['Moda', 'Beauty', 'Food', 'Tech', 'Viaggi', 'Fitness', 'Gaming', 'Musica', 'Altro'];
const COL = ['#0a5fe0', '#e08a00', '#0b1d48', '#2f7d5b', '#6b3dbd', '#d6342a', '#0d7680', '#6b4b16', '#55607a'];
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const https = u => /^https:\/\/\S+$/.test(u || '') ? u : '';
const ini = s => String(s || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const fmt = n => n >= 1000 ? (n / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + 'k' : String(n);
const has = (q, ...vals) => !q || vals.some(v => String(v || '').toLowerCase().includes(q.toLowerCase()));
const val = id => $(id).value.trim();
const int = s => parseInt(String(s || '').replace(/[^\d]/g, ''), 10) || 0;
// link per contattare: email → mailto, https → link, altro → nessun link
const contactHref = c => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c || '') ? 'mailto:' + c : https(c);

const configured = !!(firebaseConfig.apiKey && firebaseConfig.projectId);
const app = configured ? initializeApp(firebaseConfig) : null;
const auth = app && getAuth(app), db = app && getFirestore(app);
let me = null, myProfile = null, D = { profiles: [], ads: [] };

// ---------- liste pubbliche ----------
for (const [id, list, all] of [['role1', ROLES, 'Tutti i ruoli'], ['role2', ROLES, 'Cercano qualsiasi ruolo'], ['sec1', SECTORS, 'Tutti i settori'], ['sec2', SECTORS, 'Tutti i settori'],
  ['pf-ruolo', ROLES], ['pf-settore', SECTORS], ['ad-cerco', ROLES], ['ad-settore', SECTORS]])
  $(id).innerHTML = (all ? `<option value="">${all}</option>` : '') + list.map(x => `<option>${x}</option>`).join('');

const contactBtn = (c, label) => contactHref(c) ? `<a class="btn" href="${esc(contactHref(c))}" target="_blank" rel="noopener">${label}</a>` : `<span class="note">Contatto: ${esc(c)}</span>`;

function renderProfiles() {
  const q = val('q1'), r = $('role1').value, s = $('sec1').value;
  const list = D.profiles.filter(p => (!r || p.role === r) && (!s || p.sector === s) && has(q, p.name, p.city, p.bio, p.role, p.sector))
    .sort((a, b) => b.followers - a.followers);
  $('profiles').innerHTML = list.length ? list.map(p => `<article class="card">
    <div class="who">${https(p.photo) ? `<img class="pic" src="${esc(p.photo)}" alt="" referrerpolicy="no-referrer">` : `<span class="av" style="background:${COL[SECTORS.indexOf(p.sector)]}">${esc(ini(p.name))}</span>`}<div>${esc(p.name)}<div class="note">${esc([p.role, p.city].filter(Boolean).join(' · '))}</div></div></div>
    <p>${esc(p.bio)}</p>
    <div class="row"><span class="tag">${esc(p.sector)}</span>${p.followers ? `<span class="tag">${fmt(p.followers)} follower</span>` : ''}</div>
    <div class="act">${https(p.social) ? `<a class="ghost" href="${esc(p.social)}" target="_blank" rel="noopener">Social</a>` : ''}${contactBtn(p.contact, 'Contatta')}</div>
  </article>`).join('') : `<div class="empty">${q || r || s ? 'Nessun profilo con questi filtri.' : 'Ancora nessun profilo.'} <a href="#inizia">Crea il primo</a>.</div>`;
}

function renderAds() {
  const q = val('q2'), r = $('role2').value, s = $('sec2').value;
  const list = D.ads.filter(a => a.open && (!r || a.looking === r) && (!s || a.sector === s) && has(q, a.title, a.company, a.city, a.description))
    .sort((a, b) => (b.created?.seconds || 0) - (a.created?.seconds || 0));
  $('ads').innerHTML = list.length ? list.map(a => `<article class="card">
    <div class="who"><span class="av" style="background:${COL[SECTORS.indexOf(a.sector)]};border-radius:12px">${esc(ini(a.company))}</span>${esc(a.company)}</div>
    <h3>${esc(a.title)}</h3><p>${esc(a.description)}</p>
    <div class="row"><span class="tag">Cerca: ${esc(a.looking)}</span><span class="tag">${esc(a.sector)}</span><span class="tag">${esc(a.city || 'Remoto')}</span></div>
    <div class="row">${a.budget ? `<span class="money">€ ${a.budget.toLocaleString('it-IT')}</span>` : '<span class="note">Budget da concordare</span>'}</div>
    <div class="act">${contactBtn(a.contact, 'Rispondi')}</div>
  </article>`).join('') : `<div class="empty">${q || r || s ? 'Nessun annuncio con questi filtri.' : 'Ancora nessun annuncio.'} <a href="#inizia" data-tab="ad">Pubblica il primo</a>.</div>`;
}

async function load() {
  if (!configured) { $('profiles').innerHTML = $('ads').innerHTML = '<div class="empty">Il servizio non è ancora configurato.</div>'; return; }
  try {
    const [p, a] = await Promise.all([getDocs(query(collection(db, 'profiles'), where('hidden', '==', false))), getDocs(query(collection(db, 'ads'), where('hidden', '==', false)))]);
    D.profiles = p.docs.map(d => ({ id: d.id, ...d.data() }));
    D.ads = a.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (e) {
    console.error(e);
    $('profiles').innerHTML = $('ads').innerHTML = '<div class="empty">Impossibile caricare i dati, riprova tra poco.</div>';
    return;
  }
  $('n-prof').textContent = D.profiles.length; $('n-ads').textContent = D.ads.filter(a => a.open).length;
  renderProfiles(); renderAds();
}

// ---------- accesso con Google ----------
$('g-in').onclick = async () => {
  if (!configured) return $('g-err').textContent = 'Il servizio non è ancora configurato.';
  $('g-err').textContent = '';
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) return signInWithRedirect(auth, provider);
    if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request')
      $('g-err').textContent = e.code === 'auth/unauthorized-domain' ? 'Accesso non ancora abilitato per questo sito.' : 'Accesso non riuscito, riprova.';
  }
};

function renderAccount() {
  $('acct').innerHTML = me
    ? `${https(me.photoURL) ? `<img src="${esc(me.photoURL)}" alt="" referrerpolicy="no-referrer">` : ''}<a class="btn" href="#inizia">Il mio spazio</a><button class="ghost" id="out">Esci</button>`
    : `<a class="btn" href="#inizia">Unisciti</a>`;
  if (me) $('out').onclick = () => signOut(auth);
  $('signin').hidden = !!me; $('member').hidden = !me;
}

async function loadMine() {
  myProfile = null;
  const snap = await getDoc(doc(db, 'profiles', me.uid));
  if (snap.exists()) myProfile = snap.data();
  const p = myProfile || { name: me.displayName || '' };
  for (const [id, k] of [['pf-nome', 'name'], ['pf-citta', 'city'], ['pf-social', 'social'], ['pf-bio', 'bio'], ['pf-contatto', 'contact']]) $(id).value = p[k] || '';
  $('pf-follower').value = p.followers || '';
  if (p.role) $('pf-ruolo').value = p.role; if (p.sector) $('pf-settore').value = p.sector;
  if (!myProfile) $('pf-contatto').value = me.email || '';
  $('pf-count').textContent = $('pf-bio').value.length;
  $('pf-save').textContent = myProfile ? 'Salva le modifiche' : 'Pubblica il profilo';
  $('pf-del').hidden = !myProfile;
  if (!$('ad-contatto').value) $('ad-contatto').value = me.email || '';
  await renderMyAds();
}

async function renderMyAds() {
  const snap = await getDocs(query(collection(db, 'ads'), where('owner', '==', me.uid)));
  const mine = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.created?.seconds || 0) - (a.created?.seconds || 0));
  $('my-ads').innerHTML = mine.length ? `<div class="mine"><b>I tuoi annunci</b>${mine.map(a => `<div class="li"><span>${esc(a.title)} ${a.open ? '' : '<span class="note">(chiuso)</span>'}${a.hidden ? ' <span class="note">(nascosto dall’amministratore)</span>' : ''}</span>
    <span class="row">${a.open ? `<button class="ghost" type="button" data-close="${esc(a.id)}">Chiudi</button>` : ''}<button class="ghost" type="button" data-del="${esc(a.id)}">Elimina</button></span></div>`).join('')}</div>` : '';
}

const tab = which => {
  $('t-prof').setAttribute('aria-selected', which === 'prof'); $('t-ad').setAttribute('aria-selected', which === 'ad');
  $('f-prof').hidden = which !== 'prof'; $('f-ad').hidden = which !== 'ad';
};
$('t-prof').onclick = () => tab('prof'); $('t-ad').onclick = () => tab('ad');
$('pf-bio').addEventListener('input', () => $('pf-count').textContent = $('pf-bio').value.length);

$('f-prof').onsubmit = async e => {
  e.preventDefault();
  const social = val('pf-social');
  const err = !val('pf-nome') ? 'Inserisci il tuo nome' : !val('pf-bio') ? 'Racconta chi sei e cosa offri' : !val('pf-contatto') ? 'Indica un contatto per le aziende'
    : social && !https(social) ? 'Il link social deve iniziare con https://' : val('pf-follower') && !/^[\d.\s]+$/.test(val('pf-follower')) ? 'I follower devono essere un numero' : '';
  $('pf-err').textContent = err; if (err) return;
  const btn = $('pf-save'); btn.disabled = true;
  try {
    await setDoc(doc(db, 'profiles', me.uid), {
      name: val('pf-nome'), role: $('pf-ruolo').value, sector: $('pf-settore').value, city: val('pf-citta'), social,
      followers: int(val('pf-follower')), bio: val('pf-bio'), contact: val('pf-contatto'), photo: https(me.photoURL),
      hidden: myProfile?.hidden ?? false, updated: serverTimestamp(),
    });
    $('pf-err').textContent = ''; await loadMine(); await load(); location.hash = 'creator';
  } catch (e2) { console.error(e2); $('pf-err').textContent = 'Salvataggio non riuscito, controlla i campi e riprova.'; }
  btn.disabled = false;
};
$('pf-del').onclick = async () => {
  if ($('pf-del').dataset.sure !== '1') { $('pf-del').dataset.sure = '1'; $('pf-del').textContent = 'Conferma eliminazione'; return; }
  await deleteDoc(doc(db, 'profiles', me.uid)).catch(console.error);
  $('pf-del').dataset.sure = ''; $('pf-del').textContent = 'Elimina profilo';
  await loadMine(); await load();
};

$('f-ad').onsubmit = async e => {
  e.preventDefault();
  const err = !val('ad-titolo') ? 'Dai un titolo all’annuncio' : !val('ad-azienda') ? 'Inserisci il nome dell’azienda' : !val('ad-descrizione') ? 'Descrivi la collaborazione'
    : !val('ad-contatto') ? 'Indica dove ricevere le risposte' : val('ad-budget') && !/^[\d.\s€]+$/.test(val('ad-budget')) ? 'Il budget deve essere un numero' : '';
  $('ad-err').textContent = err; if (err) return;
  try {
    await addDoc(collection(db, 'ads'), {
      owner: me.uid, title: val('ad-titolo'), company: val('ad-azienda'), looking: $('ad-cerco').value, sector: $('ad-settore').value,
      budget: Math.min(int(val('ad-budget')), 1000000), city: val('ad-citta') || 'Remoto', description: val('ad-descrizione'), contact: val('ad-contatto'),
      open: true, hidden: false, created: serverTimestamp(),
    });
    for (const id of ['ad-titolo', 'ad-budget', 'ad-descrizione']) $(id).value = '';
    $('ad-err').textContent = ''; await renderMyAds(); await load(); location.hash = 'annunci';
  } catch (e2) { console.error(e2); $('ad-err').textContent = 'Pubblicazione non riuscita, controlla i campi e riprova.'; }
};
$('my-ads').addEventListener('click', async e => {
  const c = e.target.closest('[data-close]'), d = e.target.closest('[data-del]');
  try {
    if (c) await updateDoc(doc(db, 'ads', c.dataset.close), { open: false });
    if (d) await deleteDoc(doc(db, 'ads', d.dataset.del));
    if (c || d) { await renderMyAds(); await load(); }
  } catch (e2) { console.error(e2); $('ad-err').textContent = 'Operazione non riuscita, riprova.'; }
});

// ---------- navigazione ----------
const VIEWS = ['creator', 'annunci', 'inizia', 'privacy'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'creator';
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  document.querySelectorAll('nav a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + v));
}
['q1', 'role1', 'sec1'].forEach(id => $(id).addEventListener('input', renderProfiles));
['q2', 'role2', 'sec2'].forEach(id => $(id).addEventListener('input', renderAds));
document.addEventListener('click', e => { if (e.target.closest('[data-tab=ad]')) tab('ad'); });
addEventListener('hashchange', route);
route(); renderAccount(); load();

if (configured) {
  getRedirectResult(auth).catch(() => { $('g-err').textContent = 'Accesso non riuscito, riprova.'; });
  onAuthStateChanged(auth, async user => {
    me = user; renderAccount();
    if (me) await loadMine().catch(console.error);
  });
}
