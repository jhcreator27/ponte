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
- URL: `https://IL-TUO-PROJECT-REF.supabase.co/functions/v1/stripe-webhook`
- Eventi: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`

Copia il **Signing secret** (inizia con `whsec_`).

## 4. Portale clienti
*Impostazioni* → *Billing* → *Customer portal*: attivalo e consenti disdetta e cambio metodo di pagamento.

## 5. Chiavi su GitHub
Repository **ponte** → *Settings → Secrets and variables → Actions*:

- **Secrets**: `STRIPE_SECRET_KEY` (inizia con `sk_live_` o `sk_test_`) e `STRIPE_WEBHOOK_SECRET` (inizia con `whsec_`)
- **Variable** `STRIPE_PRICES`: tutti gli ID prezzo, uno per riga:

```
STRIPE_PRICE_BUSINESS_M=price_...
STRIPE_PRICE_BUSINESS_Y=price_...
STRIPE_PRICE_AGENCY_M=price_...
STRIPE_PRICE_AGENCY_Y=price_...
STRIPE_PRICE_PREMIUM_M=price_...
STRIPE_PRICE_PREMIUM_Y=price_...
STRIPE_PRICE_PROSTUDIO_M=price_...
STRIPE_PRICE_PROSTUDIO_Y=price_...
STRIPE_PRICE_FEATURED=price_...
```

Poi *Actions → Pubblica PONTE → Run workflow*: le chiavi passano alle funzioni su Supabase e i pulsanti dei piani diventano attivi.
