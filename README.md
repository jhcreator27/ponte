# PONTE

Marketplace per collaborazioni tra aziende e creator, che funziona **solo con GitHub**:

- **Sito**: GitHub Pages → https://jhcreator27.github.io/ponte/
- **Account**: l'account GitHub di ciascun utente.
- **Database**: le issue di questo repository. Proposte, profili creator e candidature si inviano con i moduli in `.github/ISSUE_TEMPLATE`.
- **Automazione**: GitHub Actions (`.github/workflows/deploy.yml`). Quando una issue cambia, controlla i dati e i limiti del piano, poi rigenera il sito in pochi minuti. Ogni notte toglie le proposte scadute.

## Come funziona per gli utenti
- **Aziende**: "Pubblica una proposta" apre il modulo su GitHub. Ogni candidatura arriva come notifica di GitHub e si risponde nei commenti. Per chiudere la proposta si chiude la issue.
- **Creator**: creano il profilo con un modulo, poi "Candidati" apre il modulo di candidatura già compilato con il numero della proposta.
- Tutto è **pubblico**: lo dicono anche il sito e i moduli.

## Limiti dei piani (controllati in automatico)
| | Gratis | A pagamento |
|---|---|---|
| Aziende | Starter: 1 proposta aperta | Business 10 · Agency illimitate |
| Creator | Free: 5 candidature al mese | Premium e Pro Studio illimitate |

Se un modulo è compilato male, l'automazione mette l'etichetta `da-correggere` e spiega cosa sistemare. Se si supera il limite, chiude la issue con un messaggio e il link ai piani.

## Messa online (una volta)
1. **Repository pubblico**: *Settings → General → Change visibility → Public*. Serve per GitHub Pages con l'account gratuito e perché gli utenti possano aprire le issue.
2. **Pages**: *Settings → Pages → Source*: **GitHub Actions**.
3. **Avvio**: *Actions → Pubblica PONTE → Run workflow*. Il primo giro crea anche le etichette.

## Gestione
- **Piani, annunci, link di pagamento**: `data/impostazioni.json`. Vedi [PAGAMENTI.md](PAGAMENTI.md).
- **Nascondere un contenuto**: chiudi la issue, oppure aggiungi l'etichetta `nascosto`.
- **Bloccare un utente molesto**: *Settings → Moderation options → Blocked users*.

## Sviluppo
```bash
npm install
npm test     # prove di lettura dei moduli e limiti dei piani
npm run dev
```

## Testi legali
Termini, Privacy e Cookie sono testi provvisori: falli rivedere a un legale prima del lancio.
