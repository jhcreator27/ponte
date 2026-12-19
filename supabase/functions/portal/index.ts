import { cors, currentUser, json, siteUrl, stripe } from '../_shared/common.ts';

// Pagina Stripe dove l'utente gestisce abbonamento, fatture e metodo di pagamento
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const s = stripe();
  const me = await currentUser(req);
  if (!me) return json({ error: 'Accedi per continuare' }, 401);
  if (!s || !me.customer) return json({ error: 'Nessun abbonamento da gestire' }, 400);
  const session = await s.billingPortal.sessions.create({ customer: me.customer, return_url: `${siteUrl()}/#attivita` });
  return json({ url: session.url });
});
