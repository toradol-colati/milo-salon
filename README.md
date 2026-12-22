# Milo Salon

L'agenda del negozio di Milo: appuntamenti, clienti, chiusure e ferie. Una sola app per iPhone, Android e browser, con i dati aggiornati in tempo reale.

Questa è la **versione di prova (v0)**: la usa solo Milo. La prenotazione da parte dei clienti (v1) si aggiunge sopra questa base; il piano completo è nel PRD del progetto.

## Cosa fa

- **Agenda** del giorno e della settimana, aggiornata in tempo reale. Si tocca un orario per inserire un appuntamento, si tiene premuto per bloccarlo.
- **Appuntamenti**: inserimento rapido (cliente dalla rubrica o nuovo, servizio, orario), spostamento, disdetta, nota, «fatto» e «non si è presentato» con contatore delle assenze sul cliente.
- **Clienti**: rubrica con ricerca per nome o telefono, scheda con storico e note, chiamata con un tocco. Una scheda eliminata resta 30 giorni nel cestino; i dati di un cliente si esportano in un file.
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

### 3. Account di Milo

Dall'app non ci si può registrare: gli account di chi lavora in negozio si creano da terminale. La password deve avere almeno 10 caratteri.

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

`npm run e2e` compila la versione web, la apre in Chrome e ripercorre otto giri completi: accesso, agenda, cliente eliminato e ripreso, appuntamento disdetto e rimesso, cestino, registro, verifica in due passaggi, un dispositivo scollegato da un altro. Lascia una fotografia di ogni schermata in `e2e/.results/schermate/`.

Servono il server acceso (`npx convex dev`), `SITE_URL` impostata a `http://localhost:8081` e un account **di prova**: le prove accendono e spengono la verifica in due passaggi, quindi mai quello vero di Milo.

```bash
npx playwright install chromium   # solo la prima volta
E2E_EMAIL=prova@example.com E2E_PASSWORD='la-sua-password' npm run e2e
```

Se una prova si interrompe a metà l'account può restare con la verifica accesa: la spegne `setup:resetTwoFactor`.

## Stato delle prove

- **Server e regole**: 155 test automatici (orari, fuso e ora legale, sovrapposizioni, permessi, sessioni chiuse, rubrica, chiusure, cestino, registro, sospensione degli accessi).
- **Browser**: otto percorsi automatici sulla versione compilata (`npm run e2e`). A mano: server che sparisce e torna, uscita, ricarica della pagina, indirizzi interni, cambio password.
- **iPhone e Android**: il pacchetto si compila per entrambi, ma l'app **non è ancora stata provata su un telefono vero**. È il primo controllo da fare con Expo Go; cosa guardare è in [docs/DECISIONI.md](docs/DECISIONI.md#da-verificare-sul-telefono). Vibrazioni e «tieni premuto» col dito si provano solo lì.

## Verso la pubblicazione

Non ancora fatto, in ordine:

1. Chiedere a Milo i dati veri (servizi, durate, prezzi, orari, indirizzo) e inserirli dalle Impostazioni.
2. Scegliere nome e icona definitivi, e gli identificativi dell'app (`ios.bundleIdentifier`, `android.package` in `app.json`): dipendono dagli account Apple e Google, che conviene intestare a Milo.
3. Server di produzione: `npx convex deploy`, con le sue variabili (`BETTER_AUTH_SECRET` diversa da quella di sviluppo, `SITE_URL` con l'indirizzo vero, **senza** `ALLOW_EXPO_GO`).
4. App per i telefoni con EAS (`npx eas-cli@latest build`); versione web con `npx expo export --platform web`, che produce in `dist/` un sito statico da pubblicare su un hosting qualsiasi.
5. Prima del lancio: revisione di sicurezza (`/security-review`) e la lista in [docs/SECURITY.md](docs/SECURITY.md#prima-del-lancio).
