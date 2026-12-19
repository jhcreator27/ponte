# PONTE

Marketplace per collaborazioni tra aziende e creator. Le aziende pubblicano proposte di collaborazione per campagne pubblicitarie, i creator si candidano, le due parti si scrivono. La piattaforma guadagna con abbonamenti, profili Premium e annunci.

## Cosa c'è

- **Login** con email e password (Netlify Identity), conferma email, recupero password.
- **Database** Postgres (Netlify Database): profili, proposte, candidature, messaggi, annunci, segnalazioni.
- **Piani con limiti applicati dal server**
  - Aziende: Starter gratis (1 proposta attiva, 10 candidature visibili), Business € 49/mese, Agency € 149/mese.
  - Creator: Free (5 candidature al mese), Premium € 9,90/mese, Pro Studio € 29/mese.
  - Annuale con sconto del 20%. Proposta in evidenza € 19 per 7 giorni.
- **Pagamenti Stripe**: Checkout, gestione abbonamento e webhook. Finché Stripe non è configurato, i pulsanti mostrano "Pagamenti in arrivo".
- **Admin** (`/#admin`): numeri della piattaforma, annunci sponsorizzati, segnalazioni.

## Messa online su Netlify

1. Su Netlify apri il progetto **ponte-marketplace** → *Project configuration* → *Build & deploy* → *Link repository* e scegli questo repository GitHub. Build command `npm run build`, publish directory `dist` (già in `netlify.toml`).
2. Attiva il login: *Project configuration* → *Identity* → **Enable Identity**. Registrazione: *Open*.
3. Variabile d'ambiente `ADMIN_EMAILS` con la tua email (più email separate da virgola).
4. Il database si crea da solo al primo deploy (pacchetto `@netlify/database`), con le tabelle in `netlify/database/migrations`.
5. Per i pagamenti segui [STRIPE_SETUP.md](STRIPE_SETUP.md).

Il login non funziona con `netlify dev` in locale: si prova sul sito pubblicato o su un deploy preview.

## Sviluppo

```bash
npm install
npm test        # prove dell'API su un Postgres locale
npm run build
```

## Testi legali

Termini, Privacy e Cookie sono testi provvisori: falli rivedere a un legale e completa i dati del titolare prima del lancio.
