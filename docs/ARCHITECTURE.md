# Architettura

Come è fatta l'app e perché. Per i dati vedi [DATABASE.md](DATABASE.md), per la sicurezza [SECURITY.md](SECURITY.md), per le scelte rispetto al piano [DECISIONI.md](DECISIONI.md).

## Il quadro

```
  iPhone / Android / browser            Convex (cloud)
 ┌──────────────────────────┐         ┌────────────────────────────────┐
 │ App Expo (src/)          │  WSS    │ Funzioni (convex/*.ts)         │
 │  schermate, componenti   │◄───────►│  query: leggono, in tempo reale│
 │                          │         │  mutation: scrivono, una       │
 │ Regole comuni (shared/)  │         │  transazione alla volta        │
 │  fuso, orari, formati    │         │ Regole comuni (shared/)        │
 │                          │  HTTPS  │ Accesso: Better Auth           │
 │ Accesso (Better Auth)    │────────►│  /api/auth/*                   │
 └──────────────────────────┘         │ Database                       │
                                      └────────────────────────────────┘
```

Un solo codice per tre piattaforme. Non c'è un server da gestire: Convex ospita funzioni e database. Il codice in `shared/` gira sia nell'app sia sul server, così le due parti calcolano orari e disponibilità allo stesso modo.

## Cartelle

| Cartella | Contenuto |
| --- | --- |
| `src/app/` | Le schermate. Ogni file è un indirizzo (Expo Router) |
| `src/components/` | Pezzi riusati: pulsanti, campi, intestazioni, griglie dell'agenda, movimento |
| `src/lib/` | Collegamento a Convex, accesso, piccoli strumenti dell'app |
| `src/theme/` | Colori, caratteri, spaziature, angoli, tempi delle animazioni |
| `convex/` | Funzioni del server, schema del database, accesso, pulizie notturne |
| `shared/` | Regole pure: fuso orario, orari liberi, formati, telefoni |
| `e2e/` | Prove nel browser (Playwright) |
| `.github/workflows/` | Controlli automatici a ogni modifica caricata su GitHub |
| `docs/` | Questa documentazione |

I nomi nel codice sono in inglese; testi dell'interfaccia, commenti e documentazione in italiano.

## Le schermate

```
sign-in                         Accesso
(app)/                          Solo per chi è collegato e lavora in negozio
  (tabs)/index                  Agenda (giorno e settimana)
  (tabs)/clients                Rubrica
  (tabs)/blocks                 Chiusure
  (tabs)/settings               Impostazioni
  appointment/new               Nuovo appuntamento        (modulo)
  appointment/[id]              Dettaglio appuntamento
  appointment/move              Sposta                    (modulo)
  block/new                     Nuova chiusura            (modulo)
  client/new                    Nuovo cliente             (modulo)
  client/[id]                   Scheda cliente
  settings/services, service    Servizi e prezzi
  settings/hours                Orari di apertura
  settings/rules                Regole dell'agenda
  settings/shop                 Dati del negozio
  settings/security             Sicurezza: password, verifica, dispositivi
  settings/password             Cambia password           (modulo)
  settings/two-factor           Verifica in due passaggi
  settings/trash                Cestino
  settings/activity             Registro delle attività
```

`src/app/_layout.tsx` decide tra accesso e app in base alla sessione. Quando la sessione cambia senza che Milo sia uscito (password nuova, verifica in due passaggi accesa o spenta) tiene l'app dov'è finché Convex riconosce quella nuova: altrimenti la schermata di accesso comparirebbe per un attimo e si perderebbe il punto in cui si era. `src/app/(app)/_layout.tsx` controlla, chiedendolo al server, che l'account lavori in negozio: altrimenti mostra «Account non abilitato».

I moduli salgono dal basso a tutto schermo e si chiudono con la X. I messaggi brevi, con il loro «Annulla», sono componenti dell'app (`src/components/feedback.tsx`), uguali su tutte le piattaforme. Le azioni pesanti si confermano tenendo premuto (`HoldButton` in `src/components/button.tsx`).

## Come arrivano i dati

Le schermate leggono con `useStaffQuery`, una sottile aggiunta a `useQuery` di Convex che aspetta finché non c'è una sessione aperta. Ogni lettura è un **abbonamento**: quando un dato cambia sul server, Convex rimanda il risultato e la schermata si ridisegna. Per questo l'agenda è in tempo reale senza codice apposta.

Mentre il primo risultato arriva, la schermata mostra la propria sagoma (`Skeleton` e `Bone` in `src/components/motion.tsx`). Gli elenchi lunghi, rubrica e registro, arrivano a pagine e ne chiedono un'altra scorrendo (`useStaffPaginatedQuery`).

L'agenda carica sempre la **settimana intera** (`agenda:range`): passare da un giorno all'altro è immediato. Giorno e vista mostrati stanno in un piccolo archivio fuori dai componenti (`src/lib/agenda-store.ts`), perché anche altre schermate li cambiano: salvato un appuntamento per giovedì, l'agenda si apre su giovedì.

Le scritture sono **mutation**: ognuna è una transazione, e due mutation che toccano gli stessi dati non possono passare entrambe. È questo che impedisce la doppia prenotazione, senza lucchetti scritti a mano.

## Le regole dell'agenda

Stanno in `convex/lib/schedule.ts` e `shared/slots.ts`.

- Un appuntamento occupa l'intervallo tra inizio e fine (fine esclusa). I disdetti non occupano nulla.
- **Sovrapposizione con un altro appuntamento: sempre rifiutata.**
- **Fuori dagli orari di apertura o dentro un blocco: rifiutato**, a meno che la richiesta dica `force`. L'app lo manda solo dopo che Milo ha confermato l'avviso.
- La durata viene dal servizio nel momento in cui si salva. Cambiare poi la durata del servizio non tocca gli appuntamenti già presi.
- Spostare mantiene la durata. Cambiare servizio ricalcola la fine e controlla che non invada l'appuntamento dopo.
- Rimettere in agenda un appuntamento disdetto è permesso solo se l'orario è ancora libero.

Gli errori previsti (`OVERLAP`, `OUTSIDE_HOURS`, `BLOCKED`, `INVALID`, `NOT_FOUND`, `UNAUTHENTICATED`, `FORBIDDEN`) viaggiano come `ConvexError` con un codice e un messaggio in italiano già pronto da mostrare (`shared/errors.ts`, `src/lib/errors.ts`).

## Il tempo

Tutti gli istanti sono salvati in **millisecondi UTC**. Il negozio ragiona in ora italiana, e la conversione la fa `shared/time.ts` senza usare le funzioni di fuso del dispositivo: conosce la regola europea (ora legale dall'ultima domenica di marzo all'ultima di ottobre, cambio alle 01:00 UTC). Il risultato è lo stesso ovunque giri il codice.

Un giorno è una stringa `AAAA-MM-GG`; un orario del giorno è il numero di minuti dalla mezzanotte. `useNow` (`src/lib/now.ts`) dà l'istante attuale e si aggiorna a ogni minuto e quando l'app torna in primo piano.

## L'accesso

Better Auth gira dentro Convex (`convex/auth.ts`) ed espone le sue rotte su `/api/auth/*`. Email e password, niente registrazione dall'app.

1. L'app manda email e password. Prima di controllarle il server conta il tentativo (`convex/signInGuard.ts`): dopo cinque errori l'accesso con quell'email è sospeso per un quarto d'ora. Se la verifica in due passaggi è attiva, chiede anche il codice dell'app di autenticazione o un codice di riserva. Poi Better Auth risponde con una sessione.
2. La sessione viene salvata sul dispositivo: nel **portachiavi** su iPhone e Android, in `localStorage` nel browser.
3. Con la sessione l'app chiede a Better Auth un gettone a breve scadenza (JWT) e lo passa a Convex, che da quel momento sa chi sta chiamando.
4. Ogni funzione controlla che la sessione scritta nel gettone sia ancora aperta, poi cerca quell'utente nella tabella `staff`. Se manca una delle due cose, rifiuta.

Quando una sessione viene chiusa da fuori (un altro dispositivo la scollega, la password viene reimpostata) il server lo dice subito a `me:get`, che l'app tiene sempre aperta: le altre letture si fermano, l'app chiede conferma a Better Auth e torna alla schermata di accesso (`useSessionRefusal` in `src/components/session-recovery.tsx`). Uscita, cambio password e verifica in due passaggi chiudono o sostituiscono la sessione di questo stesso dispositivo: passano da `changingSession` (`src/lib/auth-client.ts`), che evita di scambiarle per uno scollegamento.

Accessi, sospensioni, cambi di password e della verifica finiscono nel registro delle attività, come ogni modifica ai dati (`convex/lib/audit.ts`).

Su iPhone e Android un plugin serve solo al browser e viene escluso dal pacchetto (`metro.config.js`): si porterebbe dietro codice che il motore JavaScript di React Native non accetta.

## Quando la rete manca

- **Durante l'uso.** Le schermate restano con gli ultimi dati. Dopo tre secondi senza collegamento, in cima a ogni schermata compare «Senza connessione» (`src/components/connection-notice.tsx`). Un salvataggio fatto in quel momento resta in attesa e parte da solo quando la rete torna.
- **All'apertura.** La sessione salvata basta per entrare: l'app mostra «Mi sto ricollegando» e riprova da sola (`src/components/session-recovery.tsx`). Se invece il server risponde che la sessione non vale più, torna alla schermata di accesso.

L'app non funziona senza rete: senza collegamento non si leggono dati nuovi. Questi accorgimenti servono a superare i vuoti di qualche secondo senza perdere il lavoro né l'accesso.

## Aspetto

Solo tema chiaro. Carta color crema, inchiostro scuro, un solo accento arancione; Fraunces per i titoli, Instrument Sans per il resto; icone Lucide. I valori stanno tutti in `src/theme/index.ts`, il perché di ognuno in [DECISIONI.md](DECISIONI.md#linguaggio-visivo).

Il movimento passa da `src/components/motion.tsx` e le vibrazioni da `src/lib/haptics.ts`: le schermate non animano nulla per conto loro. Chi ha attivato «riduci movimento» sul telefono non vede animazioni.

Le intestazioni sono disegnate dall'app, non dal sistema: stesso aspetto su tutte le piattaforme. Su schermi larghi i contenuti restano in una colonna centrale di 640 punti.

## Prove

| Cosa | Con che cosa | Dove |
| --- | --- | --- |
| Regole pure (fuso, orari, formati, telefoni) | vitest | `shared/*.test.ts` |
| Funzioni del server, permessi compresi | vitest + convex-test, che simula Convex | `convex/*.test.ts` |
| Schermate, sui percorsi principali | Chrome guidato da Playwright contro un server Convex vero | `e2e/*.e2e.ts` |

`convex/access.test.ts` elenca tutte le funzioni pubbliche e controlla che rifiutino chi non è collegato e chi non lavora in negozio. Se si aggiunge una funzione senza aggiungerla all'elenco, il test fallisce.

Su GitHub, a ogni modifica caricata, partono da soli stile, tipi, test, compilazione dei pacchetti per iPhone e Android e controllo delle falle note nelle dipendenze (`.github/workflows/ci.yml`). Le prove nel browser non ne fanno parte, perché hanno bisogno di un server Convex acceso: si lanciano a mano con `npm run e2e` (come, nel [README](../README.md#prove-nel-browser)).

## Cosa cambia con la v1

- Un secondo tipo di utente, il cliente, con accesso senza password e funzioni proprie che vedono **solo i suoi** dati. Le funzioni di oggi restano riservate allo staff.
- Una pagina pubblica con gli orari liberi, calcolati con `freeSlotStarts` di `shared/slots.ts`, e le regole per i clienti che oggi si impostano ma non hanno effetto.
- Promemoria e avvisi: funzioni programmate di Convex più un servizio per email e notifiche.
- Sul web, rivedere dove sta la sessione ([SECURITY.md](SECURITY.md)).
