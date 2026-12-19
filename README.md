# PONTE

Mette in contatto aziende, creator e professionisti. Tre funzioni:

1. **Profili professionali**: creator, fotografi, videomaker e altri si iscrivono con un modulo.
2. **Ricerca dei creator**: per nome, città, ruolo e settore.
3. **Annunci di collaborazione**: le aziende pubblicano cosa cercano, i professionisti rispondono nei commenti.

Funziona **solo con GitHub**: il sito è su GitHub Pages, ogni profilo e ogni annuncio è una issue di questo repository, e un'automazione rigenera il sito a ogni modifica.

## Messa online (una volta)
1. Rendi il repository **pubblico**: *Settings → General → Change visibility*.
2. *Settings → Pages → Source*: **GitHub Actions**.
3. *Actions → Pubblica PONTE → Run workflow*.

Il sito: https://jhcreator27.github.io/ponte/

## Gestione
- **Togliere** un profilo o un annuncio: chiudi la issue, oppure aggiungi l'etichetta `nascosto`.
- **Utenti molesti**: *Settings → Moderation options → Blocked users*.

## File
- `site/index.html`: il sito (una sola pagina, senza dipendenze).
- `.github/ISSUE_TEMPLATE/`: i moduli per profili e annunci.
- `scripts/build.mjs`: legge le issue e scrive `site/data.json`.
- `npm test`: prove della lettura dei moduli.
