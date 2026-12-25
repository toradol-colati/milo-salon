# Milo Salon

L'app del negozio di Milo: lui tiene l'agenda, i clienti prenotano da soli. Una sola app per iPhone, Android e browser, con i dati aggiornati in tempo reale. Chi entra vede le schermate che gli spettano.

## Cosa fa per i clienti

- **Prenotare**: servizio, giorno e ora fra quelli liberi. Si sceglie anche senza account; ci si registra solo per confermare, e la scelta è ancora lì.
- **Account**: registrazione con codice di conferma per email, accesso, password dimenticata, cambio di email e password.
- **Appuntamenti**: spostare e disdire entro il preavviso deciso da Milo, storico, «Riprenota».
- **Email**: conferma, spostamento, disdetta e promemoria.
- **I propri dati**: informativa, copia scaricabile, cancellazione dell'account.

Le prenotazioni nascono **chiuse**. Le apre Milo da Impostazioni, «Prenotazioni dei clienti», quando ha scritto chi risponde dei dati e per quanto tenerli.

## Cosa fa per Milo

- **Agenda** del giorno e della settimana, aggiornata in tempo reale. Si tocca un orario per inserire un appuntamento, si tiene premuto per bloccarlo.
- **Appuntamenti**: inserimento rapido (cliente dalla rubrica o nuovo, servizio, orario), spostamento, disdetta, nota, «fatto» e «non si è presentato» con contatore delle assenze sul cliente.
- **Clienti**: chi si registra compare da solo in rubrica; se il numero c'era già, l'app propone di unire le due schede. Rubrica con ricerca per nome o telefono, scheda con storico e note, chiamata con un tocco. Una scheda eliminata resta 30 giorni nel cestino; i dati di un cliente si esportano in un file.
- **Chiusure**: blocchi di qualche ora o ferie di più giorni, con motivo. Prima di salvare mostra gli appuntamenti coinvolti e chiede se disdirli.
- **Impostazioni**: servizi con durata e prezzo, orari di apertura, regole dell'agenda, dati del negozio.
- **Sicurezza**: verifica in due passaggi con un'app di autenticazione, cambio password, accesso sospeso dopo cinque tentativi sbagliati, registro di accessi e modifiche.

Servizi, durate, prezzi e orari con cui l'app parte sono **segnaposto**: si cambiano tutti dalle Impostazioni, senza toccare il codice.

## Com'è fatta

| Parte | Tecnologia | Cartella |
| --- | --- | --- |
| App (iPhone, Android, web) | Expo SDK 58, React Native, Expo Router | `src/` |
| Server e database | Convex | `convex/` |
| Accesso | Better Auth dentro Convex | `convex/auth.ts`, `src/lib/auth-client.ts` |
| Regole su orari e fuso | TypeScript puro, usato da app e server | `shared/` |

Per i dettagli: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DATABASE.md](docs/DATABASE.md), [docs/SECURITY.md](docs/SECURITY.md). Le scelte prese rispetto al piano sono in [docs/DECISIONI.md](docs/DECISIONI.md).

## Farla partire

Servono Node.js 22.13 o più recente e un account [Convex](https://www.convex.dev) (il piano gratuito basta).

### 1. Codice e dipendenze

```bash
git clone https://github.com/toradol-colati/milo-salon.git
cd milo-salon
npm install
```

### 2. Server

```bash
npx convex dev
```

La prima volta chiede di accedere a Convex e di creare il progetto, poi scrive in `.env.local` l'indirizzo del server (`EXPO_PUBLIC_CONVEX_URL`). Va lasciato aperto: a ogni modifica in `convex/` aggiorna il server.

> **Prima di creare il progetto** conviene scegliere la regione europea come predefinita nelle impostazioni del team su Convex: i dati dei clienti restano in Europa, e la regione di un progetto non si può cambiare dopo. Dettagli in [docs/SECURITY.md](docs/SECURITY.md#privacy-gdpr).

Al primo avvio segnala che manca `BETTER_AUTH_SECRET`: è previsto. In un altro terminale:

```bash
# Chiave con cui vengono firmate le sessioni. Obbligatoria.
npx convex env set BETTER_AUTH_SECRET "$(openssl rand -base64 32)"

# Indirizzo da cui si apre la versione web. Serve solo per usarla dal browser.
npx convex env set SITE_URL http://localhost:8081

# Solo in sviluppo: permette l'accesso da Expo Go sul telefono.
npx convex env set ALLOW_EXPO_GO true
```

Se `npx convex dev` si era fermato, va rilanciato.

#### Email

Le email partono da [Resend](https://resend.com) (gratis fino a 100 al giorno e 3.000 al mese, dicembre 2026). Serve un dominio proprio, verificato su Resend con i record DNS che indica lui. Poi:

```bash
npx convex env set RESEND_API_KEY "re_…"
npx convex env set EMAIL_FROM "Milo Salon <prenotazioni@dominio-del-negozio.it>"
```

Senza queste due variabili l'app funziona per Milo ma i clienti non possono registrarsi: il codice di conferma non partirebbe.

### 3. Account di Milo

Dall'app si registrano solo i clienti: l'account di chi lavora in negozio si crea da terminale. La password deve avere almeno 10 caratteri.

```bash
npx convex run setup:createAdmin '{"email":"milo@example.com","password":"una-password-lunga","name":"Milo"}'
```

Per provare l'app con un'agenda già piena (clienti e appuntamenti inventati, solo su un database senza clienti):

```bash
npx convex run setup:seedDemo
```

### 4. App

```bash
npx expo start
```

- **Browser**: premere `w`. Si apre su `http://localhost:8081`.
- **Telefono**: installare Expo Go e inquadrare il codice QR. Telefono e computer devono essere sulla stessa rete Wi‑Fi.

## Comandi utili

| Comando | A cosa serve |
| --- | --- |
| `npm test` | Test automatici di server e regole (vitest) |
| `npm run typecheck` | Controllo dei tipi |
| `npm run lint` | Controllo dello stile |
| `npx expo export --platform ios --platform android` | Verifica che l'app per i telefoni si compili |
| `npm run e2e` | Prove nel browser sull'app vera (vedi sotto) |
| `npx convex run setup:setPassword '{"email":"…","password":"…"}'` | Cambia la password di un account, chiude le sue sessioni e toglie la sospensione per troppi tentativi |
| `npx convex run setup:resetTwoFactor '{"email":"…"}'` | Spegne la verifica in due passaggi a chi ha perso telefono e codici di riserva |
| `npx convex run setup:reindexClients` | Ricalcola la ricerca della rubrica (serve solo se cambia il modo di cercare) |

Lint e controllo dei tipi vanno lanciati prima di considerare finita una modifica. Su GitHub gli stessi controlli partono da soli a ogni modifica caricata (`.github/workflows/ci.yml`).

### Prove nel browser

`npm run e2e` compila la versione web, la apre in Chrome e ripercorre quattordici giri: otto di Milo (accesso, agenda, cliente eliminato e ripreso, appuntamento disdetto e rimesso, cestino, registro, verifica in due passaggi, un dispositivo scollegato da un altro) e sei del cliente (registrazione e prenotazione, spostamento e disdetta, porte chiuse, password dimenticata, ciò che ne vede Milo, cancellazione dell'account). Lascia una fotografia di ogni schermata in `e2e/.results/schermate/`.

Servono il server acceso (`npx convex dev`), `SITE_URL` impostata a `http://localhost:8081`, le prenotazioni aperte e un account **di prova**: le prove accendono e spengono la verifica in due passaggi, quindi mai quello vero di Milo.

I giri del cliente leggono i codici da una casella finta: un indirizzo che accetta in `POST` ciò che andrebbe a Resend e in `GET` restituisce l'elenco. Il server la usa se `EMAIL_API_URL` punta lì, quindi funziona solo con un server Convex sullo stesso computer.

```bash
npx playwright install chromium   # solo la prima volta
E2E_EMAIL=prova@example.com E2E_PASSWORD='la-sua-password' E2E_MAILBOX=http://127.0.0.1:3999 npm run e2e
```

Se una prova si interrompe a metà l'account può restare con la verifica accesa: la spegne `setup:resetTwoFactor`.

## Stato delle prove

- **Server e regole**: 210 test automatici (orari, fuso e ora legale, sovrapposizioni, permessi, sessioni chiuse, rubrica, chiusure, cestino, registro, sospensione degli accessi, prenotazione, profilo del cliente, email).
- **Browser**: quattordici percorsi automatici sulla versione compilata (`npm run e2e`). A mano: server che sparisce e torna, uscita, ricarica della pagina, indirizzi interni, cambio password.
- **Email**: provate contro una casella finta. **Nessuna è ancora partita davvero**: manca l'account Resend.
- **iPhone e Android**: il pacchetto si compila per entrambi, ma l'app **non è ancora stata provata su un telefono vero**. È il primo controllo da fare con Expo Go; cosa guardare è in [docs/DECISIONI.md](docs/DECISIONI.md#da-verificare-sul-telefono). Vibrazioni e «tieni premuto» col dito si provano solo lì.

## Verso la pubblicazione

Non ancora fatto, in ordine:

1. Chiedere a Milo i dati veri (servizi, durate, prezzi, orari, indirizzo) e inserirli dalle Impostazioni.
2. Scegliere nome e icona definitivi, e gli identificativi dell'app (`ios.bundleIdentifier`, `android.package` in `app.json`): dipendono dagli account Apple e Google, che conviene intestare a Milo.
3. Email: dominio del negozio, account Resend, le due variabili qui sopra anche in produzione.
4. Server di produzione: `npx convex deploy`, con le sue variabili (`BETTER_AUTH_SECRET` diversa da quella di sviluppo, `SITE_URL` con l'indirizzo vero, **senza** `ALLOW_EXPO_GO`).
5. App per i telefoni con EAS (`npx eas-cli@latest build`); versione web con `npx expo export --platform web`, che produce in `dist/` un sito statico da pubblicare su un hosting qualsiasi che rimandi ogni indirizzo a `index.html`.
6. Prima del lancio: revisione di sicurezza (`/security-review`) e la lista in [docs/SECURITY.md](docs/SECURITY.md#prima-del-lancio).
