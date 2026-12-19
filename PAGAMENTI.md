# Pagamenti e piani

PONTE non ha un server, quindi i pagamenti passano da **link di pagamento**: il cliente paga sulla pagina del fornitore e tu attivi il piano scrivendo il suo nome utente GitHub in un file.

## 1. Crea i link di pagamento
Va bene uno di questi, a tua scelta:

- **Stripe Payment Links** (https://dashboard.stripe.com/payment-links): crea un link per ogni piano. Negli abbonamenti aggiungi un campo personalizzato "Nome utente GitHub".
- **GitHub Sponsors** (https://github.com/sponsors): crea un livello mensile per ogni piano. Così anche i pagamenti restano su GitHub.

| Piano | Mensile | Annuale |
|---|---|---|
| Business | € 49 | € 470,40 |
| Agency | € 149 | € 1.430,40 |
| Premium (creator) | € 9,90 | € 95,04 |
| Pro Studio (creator) | € 29 | € 278,40 |
| Proposta in evidenza | € 19 una tantum | – |

## 2. Inserisci i link nel sito
Modifica `data/impostazioni.json` su GitHub e incolla i link in `link_pagamento` (devono iniziare con `https://`). Al salvataggio il sito si aggiorna da solo e i pulsanti diventano attivi.

## 3. Attiva il piano dopo un pagamento
Sempre in `data/impostazioni.json`, aggiungi il nome utente GitHub del cliente in `abbonati`:

```json
"abbonati": {
  "nome-utente-azienda": "business",
  "nome-utente-creator": "premium"
}
```

Piani validi: `business`, `agency` (aziende), `premium`, `prostudio` (creator). Quando un abbonamento finisce, togli la riga.

**Proposta in evidenza:** apri la issue della proposta e aggiungi l'etichetta `in-evidenza`; dopo 7 giorni toglila.

## Annunci sponsorizzati
In `annunci` aggiungi gli annunci da mostrare tra le proposte:

```json
"annunci": [
  { "title": "Titolo", "body": "Testo breve", "link": "https://sito-inserzionista.it", "label": "Scopri" }
]
```
