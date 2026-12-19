import { getDatabase } from '@netlify/database';
import Stripe from 'stripe';

const sql = getDatabase().sql;

// Aggiorna piano e stato nel database a partire dagli eventi Stripe (unica fonte di verità sui pagamenti).
export default async (req) => {
  const key = process.env.STRIPE_SECRET_KEY, secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!key || !secret) return new Response('Stripe non configurato', { status: 503 });
  const stripe = new Stripe(key);
  let event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), req.headers.get('stripe-signature'), secret);
  } catch {
    return new Response('Firma non valida', { status: 400 });
  }

  const seen = await sql`INSERT INTO stripe_events (id) VALUES (${event.id}) ON CONFLICT DO NOTHING RETURNING id`;
  if (!seen.length) return new Response('già gestito');

  try {
    const o = event.data.object;
    switch (event.type) {
      case 'checkout.session.completed':
        if (o.metadata?.kind === 'featured' && o.payment_status === 'paid') {
          await sql`UPDATE proposals SET featured_until = GREATEST(COALESCE(featured_until, NOW()), NOW()) + INTERVAL '7 days'
            WHERE id = ${Number(o.metadata.proposal_id)} AND brand_user_id = ${o.metadata.user_id}`;
        } else if (o.mode === 'subscription' && o.metadata?.plan) {
          await sql`UPDATE profiles SET plan = ${o.metadata.plan}, plan_status = 'active' WHERE user_id = ${o.metadata.user_id}`;
        }
        break;
      case 'customer.subscription.updated':
      case 'customer.subscription.created':
        if (o.metadata?.user_id) {
          await sql`UPDATE profiles SET plan = ${o.metadata.plan || 'free'}, plan_status = ${o.status} WHERE user_id = ${o.metadata.user_id}`;
        }
        break;
      case 'customer.subscription.deleted':
        if (o.metadata?.user_id) await sql`UPDATE profiles SET plan = 'free', plan_status = 'active' WHERE user_id = ${o.metadata.user_id}`;
        break;
      case 'invoice.payment_failed':
        await sql`UPDATE profiles SET plan_status = 'past_due' WHERE stripe_customer_id = ${o.customer} AND plan <> 'free'`;
        break;
    }
  } catch (e) {
    // fa riprovare Stripe: togli l'evento dai già gestiti
    await sql`DELETE FROM stripe_events WHERE id = ${event.id}`;
    console.error(e);
    return new Response('Errore', { status: 500 });
  }
  return new Response('ok');
};

export const config = { path: '/webhooks/stripe' };
