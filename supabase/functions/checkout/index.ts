import { admin, cors, currentUser, json, PAID, siteUrl, stripe } from '../_shared/common.ts';

// Crea una sessione Stripe Checkout: abbonamento ({plan, period}) o proposta in evidenza ({featured: id})
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const s = stripe();
  if (!s) return json({ error: 'Pagamenti in arrivo: presto potrai attivare il piano' }, 503);
  const me = await currentUser(req);
  if (!me) return json({ error: 'Accedi e completa il profilo per continuare' }, 401);
  let body: { plan?: string; period?: string; featured?: number } = {};
  try { body = await req.json(); } catch { /* corpo vuoto */ }

  let customer = me.customer;
  if (!customer) {
    customer = (await s.customers.create({ email: me.user.email, name: me.profile.company || me.profile.name, metadata: { user_id: me.user.id } })).id;
    await admin.from('billing').insert({ user_id: me.user.id, stripe_customer_id: customer });
  }

  if (body.featured) {
    const { data: p } = await admin.from('proposals').select('id').eq('id', body.featured).eq('brand_id', me.user.id).eq('status', 'open').maybeSingle();
    if (!p) return json({ error: 'Proposta non trovata' }, 404);
    const price = Deno.env.get('STRIPE_PRICE_FEATURED');
    if (!price) return json({ error: 'Pagamenti in arrivo' }, 503);
    const session = await s.checkout.sessions.create({
      mode: 'payment', customer, line_items: [{ price, quantity: 1 }],
      metadata: { user_id: me.user.id, kind: 'featured', proposal_id: String(p.id) },
      success_url: `${siteUrl()}/#attivita?ok=featured`, cancel_url: `${siteUrl()}/#attivita`,
    });
    return json({ url: session.url });
  }

  const plan = String(body.plan ?? '');
  if (!PAID[me.profile.role]?.includes(plan)) return json({ error: 'Piano non valido' }, 400);
  const price = Deno.env.get(`STRIPE_PRICE_${plan.toUpperCase()}_${body.period === 'year' ? 'Y' : 'M'}`);
  if (!price) return json({ error: 'Pagamenti in arrivo' }, 503);
  const session = await s.checkout.sessions.create({
    mode: 'subscription', customer, line_items: [{ price, quantity: 1 }], allow_promotion_codes: true,
    metadata: { user_id: me.user.id, plan }, subscription_data: { metadata: { user_id: me.user.id, plan } },
    success_url: `${siteUrl()}/#attivita?ok=plan`, cancel_url: `${siteUrl()}/#piani`,
  });
  return json({ url: session.url });
});
