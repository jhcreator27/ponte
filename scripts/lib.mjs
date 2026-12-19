// Legge le issue di GitHub (compilate con i moduli in .github/ISSUE_TEMPLATE) e applica i limiti dei piani.
export const CATEGORIES = ['Moda', 'Beauty', 'Food', 'Tech', 'Viaggi', 'Fitness', 'Gaming', 'Musica'];
export const PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'Twitch'];

// limiti per piano; Infinity = illimitato
export const LIMITS = {
  brand: { free: 1, business: 10, agency: Infinity },      // proposte aperte
  creator: { free: 5, premium: Infinity, prostudio: Infinity }, // candidature al mese
};

// Il corpo di una issue form è "### Etichetta\n\nvalore" ripetuto; i campi vuoti valgono "_No response_".
export function parseForm(body = '') {
  const out = {};
  for (const part of String(body).replace(/\r/g, '').split(/^### /m).slice(1)) {
    const nl = part.indexOf('\n');
    const key = (nl < 0 ? part : part.slice(0, nl)).trim();
    const val = nl < 0 ? '' : part.slice(nl + 1).trim();
    out[key] = val === '_No response_' ? '' : val;
  }
  return out;
}

const clip = (s, n) => String(s ?? '').trim().slice(0, n);
const dec = s => { const n = Number(String(s ?? '').replace('%', '').replace(',', '.').trim()); return Number.isFinite(n) ? n : NaN; }; // 4.5 o 4,5
const num = s => { const n = Number(String(s ?? '').replace(/[€\s.]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const today = () => new Date().toISOString().slice(0, 10);
const hasLabel = (issue, name) => (issue.labels || []).some(l => (l.name ?? l) === name);

export function planOf(settings, role, user) {
  const p = settings?.abbonati?.[String(user || '').toLowerCase()];
  return LIMITS[role]?.[p] !== undefined ? p : 'free';
}

// Restituisce { data } se la issue è valida, altrimenti { error } con il motivo da scrivere all'utente.
export function readProposal(issue) {
  const f = parseForm(issue.body);
  const budget = num(f['Budget in euro']);
  const deadline = clip(f['Scadenza candidature'], 10);
  const errors = [];
  if (!clip(f['Nome azienda'], 60)) errors.push('manca il nome dell’azienda');
  if (!CATEGORIES.includes(f['Categoria'])) errors.push('categoria non valida');
  if (!PLATFORMS.includes(f['Piattaforma'])) errors.push('piattaforma non valida');
  if (!(budget >= 50 && budget <= 1e6)) errors.push('il budget deve essere un numero tra 50 e 1.000.000');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || Number.isNaN(Date.parse(deadline))) errors.push('la scadenza deve essere nel formato AAAA-MM-GG');
  if (!clip(f['Cosa chiedi ai creator'], 1000)) errors.push('manca la descrizione');
  if (errors.length) return { error: errors.join('; ') };
  return {
    data: {
      number: issue.number, url: issue.html_url, author: issue.user?.login,
      title: clip(String(issue.title).replace(/^Proposta:\s*/i, ''), 80) || 'Proposta',
      brand: clip(f['Nome azienda'], 60), category: f['Categoria'], platform: f['Piattaforma'],
      budget: Math.round(budget), deadline, city: clip(f['Città'], 40) || 'Remoto',
      description: clip(f['Cosa chiedi ai creator'], 1000),
      featured: hasLabel(issue, 'in-evidenza'), created: issue.created_at,
    },
  };
}

export function readCreator(issue, settings) {
  const f = parseForm(issue.body);
  const followers = num(f['Follower']);
  const errors = [];
  if (!clip(f['Nome'], 60)) errors.push('manca il nome');
  if (!CATEGORIES.includes(f['Categoria'])) errors.push('categoria non valida');
  if (!PLATFORMS.includes(f['Piattaforma'])) errors.push('piattaforma non valida');
  if (!(followers >= 0)) errors.push('i follower devono essere un numero');
  if (errors.length) return { error: errors.join('; ') };
  const plan = planOf(settings, 'creator', issue.user?.login);
  return {
    data: {
      number: issue.number, url: issue.html_url, author: issue.user?.login,
      name: clip(f['Nome'], 60), handle: clip(f['Handle principale'], 40), category: f['Categoria'], platform: f['Piattaforma'],
      followers: Math.round(followers), engagement: Math.min(100, Math.max(0, dec(f['Engagement in percentuale']) || 0)),
      price_from: Math.max(0, Math.round(num(f['Prezzo da (euro a contenuto)']) || 0)), city: clip(f['Città'], 40),
      bio: clip(f['Bio'], 300), contact: clip(f['Contatto (facoltativo)'], 120), premium: plan !== 'free',
    },
  };
}

export function readApplication(issue) {
  const f = parseForm(issue.body);
  const proposal = parseInt(String(f['Numero della proposta']).replace('#', ''), 10);
  const fee = num(f['Il tuo compenso in euro']);
  const errors = [];
  if (!(proposal > 0)) errors.push('numero della proposta non valido');
  if (!(fee >= 0 && fee <= 1e6)) errors.push('il compenso deve essere un numero');
  if (!clip(f['Messaggio all\'azienda'] ?? f['Messaggio all’azienda'], 1000)) errors.push('manca il messaggio');
  if (errors.length) return { error: errors.join('; ') };
  return { data: { number: issue.number, proposal, fee: Math.round(fee), author: issue.user?.login } };
}

// Decide cosa fare con una issue appena aperta o modificata.
// openIssues: tutte le issue aperte del repository; applicationsThisMonth: candidature dell'autore nel mese.
// Ritorna { ok: true, comment? } oppure { ok: false, close: bool, label, comment }.
export function moderate(issue, { settings, openIssues = [], applicationsThisMonth = 0 }) {
  const user = issue.user?.login;
  if (hasLabel(issue, 'proposta')) {
    const r = readProposal(issue);
    if (r.error) return { ok: false, close: false, label: 'da-correggere', comment: `Per pubblicare la proposta correggi questi punti modificando la issue: ${r.error}.` };
    if (r.data.deadline < today()) return { ok: false, close: false, label: 'da-correggere', comment: 'La scadenza è già passata: modifica la issue con una data futura.' };
    const plan = planOf(settings, 'brand', user), lim = LIMITS.brand[plan];
    const mine = openIssues.filter(i => i.user?.login === user && hasLabel(i, 'proposta') && !hasLabel(i, 'oltre-il-limite') && i.number !== issue.number).length;
    if (mine + 1 > lim) return { ok: false, close: true, label: 'oltre-il-limite', comment: `Il piano ${plan === 'free' ? 'Starter' : plan} consente ${lim} ${lim === 1 ? 'proposta aperta' : 'proposte aperte'}. Chiudi una proposta oppure passa a un piano superiore: https://jhcreator27.github.io/ponte/#piani` };
    return { ok: true };
  }
  if (hasLabel(issue, 'creator')) {
    const r = readCreator(issue, settings);
    if (r.error) return { ok: false, close: false, label: 'da-correggere', comment: `Per pubblicare il profilo correggi questi punti modificando la issue: ${r.error}.` };
    const dup = openIssues.find(i => i.user?.login === user && hasLabel(i, 'creator') && i.number !== issue.number);
    if (dup) return { ok: false, close: true, label: 'doppione', comment: `Hai già un profilo creator (#${dup.number}): modifica quello.` };
    return { ok: true };
  }
  if (hasLabel(issue, 'candidatura')) {
    const r = readApplication(issue);
    if (r.error) return { ok: false, close: true, label: 'da-correggere', comment: `La candidatura non è valida: ${r.error}. Inviane una nuova da PONTE.` };
    const target = openIssues.find(i => i.number === r.data.proposal && hasLabel(i, 'proposta') && !hasLabel(i, 'oltre-il-limite'));
    const p = target && readProposal(target);
    if (!p?.data || p.data.deadline < today()) return { ok: false, close: true, label: 'non-disponibile', comment: `La proposta #${r.data.proposal} non è disponibile o è scaduta.` };
    if (p.data.author === user) return { ok: false, close: true, label: 'non-disponibile', comment: 'Non puoi candidarti a una tua proposta.' };
    const dup = openIssues.find(i => i.user?.login === user && hasLabel(i, 'candidatura') && i.number !== issue.number && readApplication(i).data?.proposal === r.data.proposal);
    if (dup) return { ok: false, close: true, label: 'doppione', comment: `Ti sei già candidato a questa proposta (#${dup.number}).` };
    const plan = planOf(settings, 'creator', user), lim = LIMITS.creator[plan];
    if (applicationsThisMonth > lim) return { ok: false, close: true, label: 'oltre-il-limite', comment: `Con il piano Free puoi inviare ${lim} candidature al mese. Con Premium sono illimitate: https://jhcreator27.github.io/ponte/#piani` };
    return { ok: true, notify: { proposal: r.data.proposal, comment: `Nuova candidatura da @${user}: #${issue.number} (compenso richiesto € ${r.data.fee})` } };
  }
  return { ok: true };
}
