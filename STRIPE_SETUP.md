# Attivare i pagamenti con Stripe

L'app funziona anche senza Stripe: i pulsanti di pagamento mostrano "Pagamenti in arrivo". Quando sei pronto:

## 1. Account
Crea l'account su https://dashboard.stripe.com/register e completa i dati dell'attività. Puoi provare tutto prima in **modalità test** (interruttore "Test mode").

## 2. Prodotti e prezzi
In *Catalogo prodotti* crea questi prodotti, ognuno con i prezzi indicati (IVA esclusa), e copia l'**ID prezzo** (inizia con `price_`):

| Prodotto | Prezzo mensile | Prezzo annuale | Variabili |
|---|---|---|---|
| Business | € 49 / mese | € 470,40 / anno | `STRIPE_PRICE_BUSINESS_M`, `STRIPE_PRICE_BUSINESS_Y` |
| Agency | € 149 / mese | € 1.430,40 / anno | `STRIPE_PRICE_AGENCY_M`, `STRIPE_PRICE_AGENCY_Y` |
| Premium (creator) | € 9,90 / mese | € 95,04 / anno | `STRIPE_PRICE_PREMIUM_M`, `STRIPE_PRICE_PREMIUM_Y` |
| Pro Studio (creator) | € 29 / mese | € 278,40 / anno | `STRIPE_PRICE_PROSTUDIO_M`, `STRIPE_PRICE_PROSTUDIO_Y` |
| Proposta in evidenza | € 19 una tantum | – | `STRIPE_PRICE_FEATURED` |

## 3. Webhook
*Sviluppatori* → *Webhook* → *Aggiungi endpoint*:
- URL: `https://ponte-marketplace.netlify.app/webhooks/stripe` (o il tuo dominio)
- Eventi: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`

Copia il **Signing secret** (inizia con `whsec_`).

## 4. Portale clienti
*Impostazioni* → *Billing* → *Customer portal*: attivalo e consenti disdetta e cambio metodo di pagamento.

## 5. Variabili su Netlify
Progetto **ponte-marketplace** → *Project configuration* → *Environment variables*. Aggiungi, segnando come segrete le prime due:

- `STRIPE_SECRET_KEY` (inizia con `sk_live_` o `sk_test_`)
- `STRIPE_WEBHOOK_SECRET`
- tutti gli ID prezzo della tabella

Poi fai un nuovo deploy (*Deploys* → *Trigger deploy*). I pulsanti dei piani diventano attivi.
