// Nomi e prezzi mensili dei piani mostrati nell'app.
// I limiti veri sono applicati nel database (funzione plan_limit in supabase/migrations).
export const PLANS = {
  brand: {
    free:     { name: 'Starter',  m: 0 },
    business: { name: 'Business', m: 49 },
    agency:   { name: 'Agency',   m: 149 },
  },
  creator: {
    free:      { name: 'Free',       m: 0 },
    premium:   { name: 'Premium',    m: 9.9 },
    prostudio: { name: 'Pro Studio', m: 29 },
  },
};

export const CATEGORIES = ['Moda', 'Beauty', 'Food', 'Tech', 'Viaggi', 'Fitness', 'Gaming', 'Musica'];
export const PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'Twitch'];
