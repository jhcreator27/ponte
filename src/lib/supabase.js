import { createClient } from '@supabase/supabase-js';

// Indirizzo e chiave pubblica (anon) del progetto Supabase: arrivano dalle variabili del repository GitHub.
// La chiave anon è pubblica per natura: i dati sono protetti dalle regole di accesso nel database.
const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configured = !!(url && key);
export const sb = configured ? createClient(url, key) : null;
