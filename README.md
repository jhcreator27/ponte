# PONTE

Mette in contatto aziende, creator e professionisti:

1. **Profili professionali**: ci si iscrive con **Continua con Google** e si compila il profilo.
2. **Ricerca dei creator**: per nome, città, ruolo e settore.
3. **Annunci di collaborazione**: le aziende pubblicano cosa cercano e ricevono le risposte al contatto indicato.

**Dove gira:** il sito è su GitHub Pages (cartella `site/`), accesso e dati su **Firebase** (Google), piano gratuito.

## Messa online (una volta)

### Firebase
1. Vai su https://console.firebase.google.com → **Aggiungi progetto** (Google Analytics non serve).
2. **Authentication → Inizia → Metodo di accesso → Google → Attiva**.
3. **Authentication → Impostazioni → Domini autorizzati → Aggiungi dominio**: `jhcreator27.github.io`.
4. **Firestore Database → Crea database** (posizione Europa, modalità produzione).
5. **Firestore Database → Regole**: incolla il contenuto di `firestore.rules` e premi **Pubblica**.
6. **Impostazioni progetto → Le tue app → icona web `</>`**: registra l'app e copia i valori `apiKey`, `authDomain`, `projectId`, `appId` in `site/firebase-config.js`.

### GitHub
1. Repository **pubblico**: *Settings → General → Change visibility* (serve per Pages con l'account gratuito).
2. *Settings → Pages → Source*: **GitHub Actions**.
3. Ogni modifica su `main` ripubblica il sito; la prima volta: *Actions → Pubblica PONTE → Run workflow*.

Il sito: https://jhcreator27.github.io/ponte/

## Gestione
- **Nascondere** un profilo o un annuncio: Firebase → Firestore Database → apri il documento → imposta `hidden` a `true`.
- Ognuno può modificare o eliminare il proprio profilo e i propri annunci dalla sezione **Unisciti**.

## Testo della privacy
È provvisorio: fallo rivedere a un legale e completa i dati del titolare prima del lancio.

## Logo
Nella cartella `brand/` ci sono il logo completo e il solo simbolo in tre versioni, con sfondo trasparente: a colori (`-color`), bianco (`-white`, per sfondi scuri) e nero (`-black`, per stampa e sfondi chiari). Sul sito: bianco su intestazione, piè di pagina e riquadro di iscrizione; a colori nell'icona e nell'area principale.
