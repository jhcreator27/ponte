import { getDatabase } from '@netlify/database';
import { getUser } from '@netlify/identity';
import Stripe from 'stripe';
import { PLANS, CATEGORIES, PLATFORMS, limits, priceEnv } from '../lib/plans.mjs';

const db = getDatabase();
const sql = db.sql;

class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const fail = (status, msg, extra) => { throw new HttpError(status, msg, extra); };

// --- validazione input (confine di fiducia) ---
function str(v, max, label, required = true) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) fail(400, `Campo obbligatorio: ${label}`);
  if (s.length > max) fail(400, `${label}: massimo ${max} caratteri`);
  return s;
}
function int(v, min, max, label) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `${label} non valido`);
  return n;
}
const oneOf = (v, list, label) => (list.includes(v) ? v : fail(400, `${label} non valido`));

const adminEmails = () => (process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
const stripe = () => (process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null);

async function auth() {
  const u = await getUser();
  if (!u) fail(401, 'Accedi per continuare');
  return u;
}
async function profileOf(u) {
  const [p] = await sql`SELECT * FROM profiles WHERE user_id = ${u.id}`;
  if (!p) fail(409, 'Completa il profilo per continuare', { needProfile: true });
  return p;
}
const isAdmin = u => !!u?.email && adminEmails().includes(u.email.toLowerCase());
const publicProfile = p => ({
  user_id: p.user_id, role: p.role, name: p.name, company: p.company, handle: p.handle, city: p.city,
  category: p.category, platform: p.platform, followers: p.followers, engagement: Number(p.engagement),
  price_from: p.price_from, bio: p.bio, premium: p.role === 'creator' && limits(p).premium,
});

// --- rotte ---
const routes = [];
const on = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

on('GET', '/stats', async () => {
  const [r] = await sql`SELECT
    (SELECT COUNT(*) FROM proposals WHERE status='open' AND NOT hidden AND deadline >= CURRENT_DATE)::int AS proposals,
    (SELECT COUNT(*) FROM profiles WHERE role='creator' AND NOT hidden)::int AS creators,
    (SELECT COALESCE(SUM(budget),0) FROM proposals WHERE status='open' AND NOT hidden AND deadline >= CURRENT_DATE)::int AS budget`;
  return r;
});

on('GET', '/config', async () => ({ payments: !!process.env.STRIPE_SECRET_KEY, plans: PLANS, categories: CATEGORIES, platforms: PLATFORMS }));

on('GET', '/proposals', async ({ url }) => {
  const q = url.searchParams;
  const cat = q.get('cat') || null, plat = q.get('plat') || null, s = (q.get('q') || '').slice(0, 60);
  const like = s ? `%${s}%` : null;
  const sort = q.get('sort');
  const rows = await sql`SELECT p.id, p.title, p.description, p.category, p.platform, p.budget, p.deadline, p.city, p.created_at,
      (p.featured_until > NOW()) AS featured, p.brand_user_id, pr.company AS brand,
      (SELECT COUNT(*) FROM applications a WHERE a.proposal_id = p.id)::int AS applicants
    FROM proposals p JOIN profiles pr ON pr.user_id = p.brand_user_id
    WHERE p.status = 'open' AND NOT p.hidden AND NOT pr.hidden AND p.deadline >= CURRENT_DATE
      AND (${cat}::text IS NULL OR p.category = ${cat})
      AND (${plat}::text IS NULL OR p.platform = ${plat})
      AND (${like}::text IS NULL OR p.title ILIKE ${like} OR p.description ILIKE ${like} OR pr.company ILIKE ${like} OR p.city ILIKE ${like})
    ORDER BY (p.featured_until > NOW()) DESC NULLS LAST,
      CASE WHEN ${sort}::text = 'budget' THEN p.budget END DESC NULLS LAST,
      CASE WHEN ${sort}::text = 'deadline' THEN p.deadline END ASC NULLS LAST,
      p.created_at DESC
    LIMIT 200`;
  const ads = await sql`SELECT id, title, body, link, label FROM ads WHERE active ORDER BY created_at DESC LIMIT 5`;
  return { proposals: rows, ads };
});

on('POST', '/proposals', async ({ body }) => {
  const u = await auth(), me = await profileOf(u);
  if (me.role !== 'brand') fail(403, 'Solo le aziende possono pubblicare proposte');
  const lim = limits(me);
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM proposals WHERE brand_user_id = ${u.id} AND status='open' AND deadline >= CURRENT_DATE`;
  if (n >= lim.proposals) fail(402, `Il piano ${lim.name} consente ${lim.proposals} ${lim.proposals === 1 ? 'proposta attiva' : 'proposte attive'}`, { upgrade: true });
  const deadline = str(body.deadline, 10, 'Scadenza');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || new Date(deadline + 'T23:59:59') < new Date()) fail(400, 'Scadenza non valida');
  const [p] = await sql`INSERT INTO proposals (brand_user_id, title, description, category, platform, budget, deadline, city)
    VALUES (${u.id}, ${str(body.title, 80, 'Titolo')}, ${str(body.description, 1000, 'Descrizione')},
      ${oneOf(body.category, CATEGORIES, 'Categoria')}, ${oneOf(body.platform, PLATFORMS, 'Piattaforma')},
      ${int(body.budget, 50, 1000000, 'Budget')}, ${deadline}, ${str(body.city, 40, 'Città', false) || 'Remoto'})
    RETURNING id`;
  return { id: p.id };
});

on('POST', '/proposals/:id/close', async ({ params }) => {
  const u = await auth();
  const r = await sql`UPDATE proposals SET status='closed' WHERE id = ${int(params.id, 1, 2e9, 'id')} AND brand_user_id = ${u.id} RETURNING id`;
  if (!r.length) fail(404, 'Proposta non trovata');
  return { ok: true };
});

on('GET', '/proposals/:id/applications', async ({ params }) => {
  const u = await auth(), me = await profileOf(u);
  const id = int(params.id, 1, 2e9, 'id');
  const [p] = await sql`SELECT id FROM proposals WHERE id = ${id} AND brand_user_id = ${u.id}`;
  if (!p) fail(404, 'Proposta non trovata');
  const lim = limits(me);
  const rows = await sql`SELECT a.id, a.fee, a.message, a.status, a.created_at, pr.*
    FROM applications a JOIN profiles pr ON pr.user_id = a.creator_user_id
    WHERE a.proposal_id = ${id} ORDER BY a.created_at`;
  const visible = rows.slice(0, lim.visibleApps === Infinity ? rows.length : lim.visibleApps);
  return {
    total: rows.length, hiddenByPlan: rows.length - visible.length, canMessage: lim.dm,
    applications: visible.map(r => ({ id: r.id, fee: r.fee, message: r.message, status: r.status, creator: publicProfile(r) })),
  };
});

on('POST', '/proposals/:id/apply', async ({ params, body }) => {
  const u = await auth(), me = await profileOf(u);
  if (me.role !== 'creator') fail(403, 'Solo i creator possono candidarsi');
  const id = int(params.id, 1, 2e9, 'id');
  const [p] = await sql`SELECT id FROM proposals WHERE id = ${id} AND status='open' AND NOT hidden AND deadline >= CURRENT_DATE`;
  if (!p) fail(404, 'Proposta non disponibile');
  const lim = limits(me);
  const [{ month, day }] = await sql`SELECT
    COUNT(*) FILTER (WHERE created_at >= date_trunc('month', NOW()))::int AS month,
    COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '1 day')::int AS day
    FROM applications WHERE creator_user_id = ${u.id}`;
  if (month >= lim.appsPerMonth) fail(402, `Hai usato le ${lim.appsPerMonth} candidature gratuite di questo mese`, { upgrade: true });
  if (day >= 30) fail(429, 'Troppe candidature oggi, riprova domani');
  try {
    await sql`INSERT INTO applications (proposal_id, creator_user_id, fee, message)
      VALUES (${id}, ${u.id}, ${int(body.fee, 0, 1000000, 'Compenso')}, ${str(body.message, 1000, 'Messaggio')})`;
  } catch (e) {
    if ((e.cause?.code ?? e.code) === '23505') fail(409, 'Ti sei già candidato a questa proposta');
    throw e;
  }
  return { ok: true };
});

on('POST', '/applications/:id/status', async ({ params, body }) => {
  const u = await auth();
  const status = oneOf(body.status, ['accepted', 'rejected', 'pending'], 'Stato');
  const r = await sql`UPDATE applications a SET status = ${status} FROM proposals p
    WHERE a.id = ${int(params.id, 1, 2e9, 'id')} AND p.id = a.proposal_id AND p.brand_user_id = ${u.id} RETURNING a.id`;
  if (!r.length) fail(404, 'Candidatura non trovata');
  return { ok: true };
});

on('GET', '/creators', async ({ url }) => {
  const q = url.searchParams;
  const cat = q.get('cat') || null, plat = q.get('plat') || null, s = (q.get('q') || '').slice(0, 60);
  const like = s ? `%${s}%` : null;
  const rows = await sql`SELECT * FROM profiles WHERE role='creator' AND NOT hidden
      AND (${cat}::text IS NULL OR category = ${cat}) AND (${plat}::text IS NULL OR platform = ${plat})
      AND (${like}::text IS NULL OR name ILIKE ${like} OR handle ILIKE ${like} OR city ILIKE ${like} OR bio ILIKE ${like})
    ORDER BY (plan IN ('premium','prostudio') AND plan_status IN ('active','trialing')) DESC, followers DESC LIMIT 200`;
  return rows.map(publicProfile);
});

on('GET', '/me', async () => {
  const u = await getUser();
  if (!u) return { user: null };
  const [p] = await sql`SELECT * FROM profiles WHERE user_id = ${u.id}`;
  if (!p) return { user: { email: u.email }, profile: null, admin: isAdmin(u) };
  const lim = limits(p);
  const [use] = p.role === 'brand'
    ? await sql`SELECT COUNT(*)::int AS used FROM proposals WHERE brand_user_id=${u.id} AND status='open' AND deadline >= CURRENT_DATE`
    : await sql`SELECT COUNT(*)::int AS used FROM applications WHERE creator_user_id=${u.id} AND created_at >= date_trunc('month', NOW())`;
  return {
    user: { email: u.email }, admin: isAdmin(u),
    profile: { ...publicProfile(p), plan: p.plan, plan_status: p.plan_status, planName: lim.name, hasBilling: !!p.stripe_customer_id },
    usage: { used: use.used, limit: p.role === 'brand' ? lim.proposals : lim.appsPerMonth },
  };
});

on('PUT', '/me', async ({ body }) => {
  const u = await auth();
  const [existing] = await sql`SELECT role FROM profiles WHERE user_id = ${u.id}`;
  const role = existing ? existing.role : oneOf(body.role, ['brand', 'creator'], 'Ruolo'); // il ruolo non si cambia dopo
  const name = str(body.name, 60, 'Nome');
  const company = role === 'brand' ? str(body.company, 60, 'Nome azienda') : null;
  const creator = role === 'creator';
  const v = {
    handle: str(body.handle, 40, 'Handle', false), city: str(body.city, 40, 'Città', false),
    category: creator ? oneOf(body.category, CATEGORIES, 'Categoria') : null,
    platform: creator ? oneOf(body.platform, PLATFORMS, 'Piattaforma') : null,
    followers: creator ? int(body.followers || 0, 0, 1e9, 'Follower') : 0,
    engagement: creator ? Math.min(100, Math.max(0, Number(body.engagement) || 0)) : 0,
    price_from: creator ? int(body.price_from || 0, 0, 1e7, 'Prezzo') : 0,
    bio: str(body.bio, 300, 'Bio', false),
  };
  await sql`INSERT INTO profiles (user_id, email, role, name, company, handle, city, category, platform, followers, engagement, price_from, bio)
    VALUES (${u.id}, ${u.email}, ${role}, ${name}, ${company}, ${v.handle}, ${v.city}, ${v.category}, ${v.platform}, ${v.followers}, ${v.engagement}, ${v.price_from}, ${v.bio})
    ON CONFLICT (user_id) DO UPDATE SET name=EXCLUDED.name, company=EXCLUDED.company, handle=EXCLUDED.handle, city=EXCLUDED.city,
      category=EXCLUDED.category, platform=EXCLUDED.platform, followers=EXCLUDED.followers, engagement=EXCLUDED.engagement,
      price_from=EXCLUDED.price_from, bio=EXCLUDED.bio`;
  return { ok: true };
});

on('GET', '/me/activity', async () => {
  const u = await auth(), me = await profileOf(u);
  if (me.role === 'brand') {
    return { proposals: await sql`SELECT p.id, p.title, p.budget, p.deadline, p.status, (p.featured_until > NOW()) AS featured,
      (SELECT COUNT(*) FROM applications a WHERE a.proposal_id = p.id)::int AS applicants
      FROM proposals p WHERE brand_user_id = ${u.id} ORDER BY created_at DESC LIMIT 100` };
  }
  return { applications: await sql`SELECT a.id, a.fee, a.status, a.created_at, p.title, pr.company AS brand
    FROM applications a JOIN proposals p ON p.id = a.proposal_id JOIN profiles pr ON pr.user_id = p.brand_user_id
    WHERE a.creator_user_id = ${u.id} ORDER BY a.created_at DESC LIMIT 100` };
});

on('GET', '/messages', async () => {
  const u = await auth();
  const rows = await sql`SELECT m.id, m.body, m.created_at, m.read, m.from_user, m.to_user,
      f.name AS from_name, f.company AS from_company, t.name AS to_name, t.company AS to_company
    FROM messages m JOIN profiles f ON f.user_id = m.from_user JOIN profiles t ON t.user_id = m.to_user
    WHERE m.from_user = ${u.id} OR m.to_user = ${u.id} ORDER BY m.created_at DESC LIMIT 200`;
  await sql`UPDATE messages SET read = TRUE WHERE to_user = ${u.id} AND NOT read`;
  return { me: u.id, messages: rows };
});

on('POST', '/messages', async ({ body }) => {
  const u = await auth(), me = await profileOf(u);
  const to = str(body.to, 80, 'Destinatario');
  if (to === u.id) fail(400, 'Destinatario non valido');
  const [dest] = await sql`SELECT user_id FROM profiles WHERE user_id = ${to} AND NOT hidden`;
  if (!dest) fail(404, 'Destinatario non trovato');
  // si può sempre rispondere a chi ci ha scritto; per iniziare una conversazione un'azienda serve Business o Agency
  const [prior] = await sql`SELECT 1 FROM messages WHERE from_user = ${to} AND to_user = ${u.id} LIMIT 1`;
  const [applied] = me.role === 'brand' ? [] : await sql`SELECT 1 FROM applications a JOIN proposals p ON p.id=a.proposal_id
    WHERE a.creator_user_id = ${u.id} AND p.brand_user_id = ${to} LIMIT 1`;
  if (!prior && !applied) {
    if (me.role !== 'brand') fail(403, 'Puoi scrivere alle aziende dopo esserti candidato a una loro proposta');
    if (!limits(me).dm) fail(402, 'I messaggi diretti ai creator sono inclusi nei piani Business e Agency', { upgrade: true });
  }
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM messages WHERE from_user = ${u.id} AND created_at >= NOW() - INTERVAL '1 minute'`;
  if (n >= 10) fail(429, 'Stai inviando troppi messaggi, aspetta un minuto');
  await sql`INSERT INTO messages (from_user, to_user, body) VALUES (${u.id}, ${to}, ${str(body.body, 1000, 'Messaggio')})`;
  return { ok: true };
});

on('POST', '/report', async ({ body }) => {
  const u = await auth();
  await sql`INSERT INTO reports (reporter, kind, target, reason) VALUES (${u.id}, ${oneOf(body.kind, ['proposal', 'profile'], 'Tipo')},
    ${str(String(body.target ?? ''), 80, 'Elemento')}, ${str(body.reason, 300, 'Motivo')})`;
  return { ok: true };
});

// --- pagamenti ---
on('POST', '/checkout', async ({ body, url }) => {
  const u = await auth(), me = await profileOf(u);
  const s = stripe();
  if (!s) fail(503, 'Pagamenti in arrivo: presto potrai attivare il piano');
  const base = url.origin;
  let customer = me.stripe_customer_id;
  if (!customer) {
    customer = (await s.customers.create({ email: u.email, name: me.company || me.name, metadata: { user_id: u.id } })).id;
    await sql`UPDATE profiles SET stripe_customer_id = ${customer} WHERE user_id = ${u.id}`;
  }
  if (body.featured) {
    const id = int(body.featured, 1, 2e9, 'Proposta');
    const [p] = await sql`SELECT id FROM proposals WHERE id = ${id} AND brand_user_id = ${u.id} AND status='open'`;
    if (!p) fail(404, 'Proposta non trovata');
    const price = process.env.STRIPE_PRICE_FEATURED || fail(503, 'Pagamenti in arrivo');
    const session = await s.checkout.sessions.create({
      mode: 'payment', customer, line_items: [{ price, quantity: 1 }],
      metadata: { user_id: u.id, kind: 'featured', proposal_id: String(id) },
      success_url: `${base}/#attivita?ok=featured`, cancel_url: `${base}/#attivita`,
    });
    return { url: session.url };
  }
  const plan = oneOf(body.plan, Object.keys(PLANS[me.role]).filter(k => k !== 'free'), 'Piano');
  const period = body.period === 'year' ? 'year' : 'month';
  const price = process.env[priceEnv(plan, period)] || fail(503, 'Pagamenti in arrivo');
  const session = await s.checkout.sessions.create({
    mode: 'subscription', customer, line_items: [{ price, quantity: 1 }], allow_promotion_codes: true,
    metadata: { user_id: u.id, plan }, subscription_data: { metadata: { user_id: u.id, plan } },
    success_url: `${base}/#attivita?ok=plan`, cancel_url: `${base}/#piani`,
  });
  return { url: session.url };
});

on('POST', '/portal', async ({ url }) => {
  const u = await auth(), me = await profileOf(u);
  const s = stripe();
  if (!s || !me.stripe_customer_id) fail(400, 'Nessun abbonamento da gestire');
  const session = await s.billingPortal.sessions.create({ customer: me.stripe_customer_id, return_url: `${url.origin}/#attivita` });
  return { url: session.url };
});

// --- admin ---
async function admin() { const u = await auth(); if (!isAdmin(u)) fail(403, 'Accesso riservato'); return u; }

on('GET', '/admin', async () => {
  await admin();
  const [stats] = await sql`SELECT
    (SELECT COUNT(*) FROM profiles WHERE role='brand')::int AS brands,
    (SELECT COUNT(*) FROM profiles WHERE role='creator')::int AS creators,
    (SELECT COUNT(*) FROM proposals WHERE status='open' AND deadline >= CURRENT_DATE)::int AS open_proposals,
    (SELECT COUNT(*) FROM applications)::int AS applications`;
  const subs = await sql`SELECT role, plan, COUNT(*)::int AS n FROM profiles WHERE plan <> 'free' AND plan_status IN ('active','trialing') GROUP BY role, plan`;
  const ads = await sql`SELECT * FROM ads ORDER BY created_at DESC`;
  const reports = await sql`SELECT * FROM reports ORDER BY created_at DESC LIMIT 100`;
  return { stats, subs, ads, reports };
});

on('POST', '/admin/ads', async ({ body }) => {
  await admin();
  const link = str(body.link, 300, 'Link');
  if (!/^https:\/\/[^\s]+$/.test(link)) fail(400, 'Il link deve iniziare con https://');
  await sql`INSERT INTO ads (title, body, link, label) VALUES (${str(body.title, 80, 'Titolo')}, ${str(body.body, 200, 'Testo')}, ${link}, ${str(body.label, 30, 'Pulsante', false) || 'Scopri'})`;
  return { ok: true };
});

on('POST', '/admin/ads/:id/toggle', async ({ params }) => {
  await admin();
  await sql`UPDATE ads SET active = NOT active WHERE id = ${int(params.id, 1, 2e9, 'id')}`;
  return { ok: true };
});

on('POST', '/admin/hide', async ({ body }) => {
  await admin();
  const hidden = body.hidden !== false;
  if (body.kind === 'proposal') await sql`UPDATE proposals SET hidden = ${hidden} WHERE id = ${int(body.target, 1, 2e9, 'id')}`;
  else if (body.kind === 'profile') await sql`UPDATE profiles SET hidden = ${hidden} WHERE user_id = ${str(body.target, 80, 'Utente')}`;
  else fail(400, 'Tipo non valido');
  return { ok: true };
});

export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api/, '') || '/';
  try {
    for (const r of routes) {
      const m = r.method === req.method && path.match(r.re);
      if (!m) continue;
      let body = {};
      if (req.method !== 'GET') { try { body = await req.json(); } catch { body = {}; } }
      if (body === null || typeof body !== 'object') body = {};
      return Response.json(await r.fn({ req, url, params: m.groups || {}, body }) ?? {}, { headers: { 'cache-control': 'no-store' } });
    }
    return Response.json({ error: 'Non trovato' }, { status: 404 });
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message, ...e.extra }, { status: e.status });
    console.error(e);
    return Response.json({ error: 'Errore del server, riprova tra poco' }, { status: 500 });
  }
};

export const config = { path: '/api/*' };
