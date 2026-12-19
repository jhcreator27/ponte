import Stripe from 'npm:stripe@23.4.0';
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';

export const cors = {
  'Access-Control-Allow-Origin': Deno.env.get('SITE_URL') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

// client con chiave di servizio: ignora le regole di accesso, usarlo solo dopo aver verificato l'utente
export const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

export const stripe = () => {
  const key = Deno.env.get('STRIPE_SECRET_KEY');
  return key ? new Stripe(key) : null;
};

// utente dal token della richiesta, con il suo profilo
export async function currentUser(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  const { data } = await admin.auth.getUser(token);
  if (!data.user) return null;
  const { data: profile } = await admin.from('profiles').select('*').eq('id', data.user.id).single();
  if (!profile) return null;
  const { data: billing } = await admin.from('billing').select('stripe_customer_id').eq('user_id', data.user.id).maybeSingle();
  return { user: data.user, profile, customer: billing?.stripe_customer_id as string | undefined };
}

export const PAID: Record<string, string[]> = { brand: ['business', 'agency'], creator: ['premium', 'prostudio'] };
export const siteUrl = () => (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '');
