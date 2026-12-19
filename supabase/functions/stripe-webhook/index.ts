import Stripe from 'npm:stripe@23.4.0';
import { admin, stripe } from '../_shared/common.ts';

// Aggiorna piano e stato a partire dagli eventi Stripe (unica fonte di verità sui pagamenti)
Deno.serve(async (req) => {
  const s = stripe(), secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!s || !secret) return new Response('Stripe non configurato', { status: 503 });
  let event: Stripe.Event;
  try {
    event = await s.webhooks.constructEventAsync(await req.text(), req.headers.get('stripe-signature') ?? '', secret, undefined, Stripe.createSubtleCryptoProvider());
  } catch {
    return new Response('Firma non valida', { status: 400 });
  }
  const { error: dup } = await admin.from('stripe_events').insert({ id: event.id });
  if (dup) return new Response('già gestito');

  try {
    const o = event.data.object as any;
    const setPlan = async (user_id: string, plan: string, plan_status: string) => {
      const { error } = await admin.from('profiles').update({ plan, plan_status }).eq('id', user_id);
      if (error) throw error;
    };
    switch (event.type) {
      case 'checkout.session.completed':
        if (o.metadata?.kind === 'featured' && o.payment_status === 'paid') {
          const until = new Date(Date.now() + 7 * 864e5).toISOString();
          const { error } = await admin.from('proposals').update({ featured_until: until }).eq('id', Number(o.metadata.proposal_id)).eq('brand_id', o.metadata.user_id);
          if (error) throw error;
        } else if (o.mode === 'subscription' && o.metadata?.plan) await setPlan(o.metadata.user_id, o.metadata.plan, 'active');
        break;
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        if (o.metadata?.user_id) await setPlan(o.metadata.user_id, o.metadata.plan || 'free', o.status);
        break;
      case 'customer.subscription.deleted':
        if (o.metadata?.user_id) await setPlan(o.metadata.user_id, 'free', 'active');
        break;
      case 'invoice.payment_failed': {
        const { data } = await admin.from('billing').select('user_id').eq('stripe_customer_id', o.customer).maybeSingle();
        if (data) await admin.from('profiles').update({ plan_status: 'past_due' }).eq('id', data.user_id).neq('plan', 'free');
        break;
      }
    }
  } catch (e) {
    await admin.from('stripe_events').delete().eq('id', event.id); // così Stripe riprova
    console.error(e);
    return new Response('Errore', { status: 500 });
  }
  return new Response('ok');
});
