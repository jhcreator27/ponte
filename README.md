# PONTE

Marketplace per collaborazioni tra aziende e creator. Le aziende pubblicano proposte di collaborazione per campagne pubblicitarie, i creator si candidano, le due parti si scrivono. La piattaforma guadagna con abbonamenti, profili Premium e annunci.

**Dove gira:** sito su **GitHub Pages**, login e database su **Supabase** (piano gratuito), pagamenti con **Stripe**. Tutto si aggiorna da solo a ogni modifica su GitHub (`.github/workflows/deploy.yml`).

## Cosa c'è

- **Login** con email e password, conferma email, recupero password (Supabase Auth).
- **Database** Postgres con regole di accesso: ognuno modifica solo i propri dati; piano, stato dell'abbonamento e "in evidenza" li cambia solo il server.
- **Limiti dei piani applicati nel database**
  - Aziende: Starter gratis (1 proposta attiva, 10 candidature visibili, niente messaggi per primi), Business € 49/mese, Agency € 149/mese.
  - Creator: Free (5 candidature al mese), Premium € 9,90/mese, Pro Studio € 29/mese.
  - Annuale −20%. Proposta in evidenza € 19 per 7 giorni.
- **Pagamenti Stripe**: Checkout, gestione abbonamento e webhook (funzioni in `supabase/functions`). Finché Stripe non è configurato i pulsanti mostrano "Pagamenti in arrivo".
- **Admin** (`#admin`): numeri della piattaforma, annunci sponsorizzati, segnalazioni.

## Messa online

### 1. Supabase (una volta)
1. Crea un account su https://supabase.com e un **nuovo progetto** (regione Europa). Annota la **password del database**.
2. *Project Settings → API*: copia **Project URL**, la chiave **anon public** e il **Project ref** (la parte iniziale dell'URL, es. `abcd1234`).
3. *Account → Access Tokens*: crea un **token di accesso**.
4. *Authentication → URL Configuration*: **Site URL** `https://jhcreator27.github.io/ponte/` e aggiungilo anche tra i **Redirect URLs**.

### 2. GitHub (una volta)
Nel repository: *Settings → Secrets and variables → Actions*.

- **Secrets**: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`
- **Variables**: `SUPABASE_PROJECT_REF`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`

Poi *Settings → Pages → Source*: **GitHub Actions**.

> GitHub Pages su un repository **privato** richiede GitHub Pro. Con l'account gratuito rendi il repository pubblico (*Settings → General → Change visibility*): nel codice non ci sono password né chiavi segrete.

Infine *Actions → Pubblica PONTE → Run workflow*. Il workflow crea le tabelle, pubblica le funzioni e mette online il sito su **https://jhcreator27.github.io/ponte/**.

### 3. Diventa amministratore
Supabase → *SQL Editor*, dopo esserti registrato sul sito:
```sql
insert into admins (email) values ('la-tua-email@esempio.it');
```

### 4. Pagamenti
Segui [STRIPE_SETUP.md](STRIPE_SETUP.md).

## Sviluppo

```bash
npm install
npm test      # prove di schema, regole di accesso e limiti su un Postgres in memoria
VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... npm run dev
```

## Testi legali

Termini, Privacy e Cookie sono testi provvisori: falli rivedere a un legale e completa i dati del titolare prima del lancio.
