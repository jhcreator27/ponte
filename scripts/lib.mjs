// Trasforma le issue compilate con i moduli di .github/ISSUE_TEMPLATE nei dati del sito.
export const ROLES = ['Creator', 'Fotografo', 'Videomaker', 'Grafico', 'Copywriter', 'Social media manager', 'Altro'];
export const SECTORS = ['Moda', 'Beauty', 'Food', 'Tech', 'Viaggi', 'Fitness', 'Gaming', 'Musica', 'Altro'];

// Il corpo di una issue form è "### Etichetta\n\nvalore" ripetuto; i campi vuoti valgono "_No response_".
export function parseForm(body = '') {
  const out = {};
  for (const part of String(body).replace(/\r/g, '').split(/^### /m).slice(1)) {
    const nl = part.indexOf('\n');
    const val = nl < 0 ? '' : part.slice(nl + 1).trim();
    out[(nl < 0 ? part : part.slice(0, nl)).trim()] = val === '_No response_' ? '' : val;
  }
  return out;
}

const clip = (s, n) => String(s ?? '').trim().slice(0, n);
const int = s => { const n = parseInt(String(s ?? '').replace(/[^\d]/g, ''), 10); return Number.isFinite(n) ? n : 0; };
const https = s => (/^https:\/\/\S+$/.test(String(s ?? '').trim()) ? String(s).trim().slice(0, 200) : '');

// null se mancano i campi obbligatori o i valori non sono tra quelli previsti
export function toProfile(issue) {
  const f = parseForm(issue.body);
  const p = {
    id: issue.number, url: issue.html_url, user: issue.user?.login,
    name: clip(f['Nome'], 60), role: f['Ruolo'], sector: f['Settore'],
    social: https(f['Profilo social principale']), followers: int(f['Follower (facoltativo)']),
    city: clip(f['Città'], 40), bio: clip(f['Chi sei e cosa offri'], 400), contact: clip(f['Contatto (facoltativo)'], 120),
  };
  return p.name && p.bio && ROLES.includes(p.role) && SECTORS.includes(p.sector) ? p : null;
}

export function toAd(issue) {
  const f = parseForm(issue.body);
  const a = {
    id: issue.number, url: issue.html_url, user: issue.user?.login, created: issue.created_at,
    title: clip(String(issue.title ?? '').replace(/^Annuncio:\s*/i, ''), 80) || 'Collaborazione',
    company: clip(f['Nome azienda'], 60), looking: f['Cerco'], sector: f['Settore'],
    budget: int(f['Budget in euro (facoltativo)']), city: clip(f['Città'], 40) || 'Remoto',
    description: clip(f['Descrizione della collaborazione'], 1000), comments: issue.comments || 0,
  };
  return a.company && a.description && ROLES.includes(a.looking) && SECTORS.includes(a.sector) ? a : null;
}
