# Database

I dati stanno in Convex. Lo schema è in `convex/schema.ts` ed è la fonte di verità: questo documento lo spiega.

Convenzioni valide ovunque:

- gli **istanti** sono millisecondi UTC, sempre a minuto intero;
- gli **orari del giorno** (aperture) sono minuti dalla mezzanotte, in ora italiana;
- ogni documento ha in più `_id` e `_creationTime`, aggiunti da Convex.

## Tabelle

### `staff`

Chi può usare l'agenda. Oggi contiene solo Milo.

| Campo | Tipo | Note |
| --- | --- | --- |
| `userId` | testo | L'identificativo dell'utente in Better Auth |
| `name` | testo | |
| `role` | `'admin'` | Un solo ruolo, per ora |

Indice `by_userId`. Si scrive solo da terminale, con `setup:createAdmin`.

### `settings`

Un solo documento: dati del negozio, orari, regole. Se manca, il server usa i valori di partenza di `shared/defaults.ts`.

| Campo | Tipo | Note |
| --- | --- | --- |
| `shopName`, `address`, `phone` | testo | |
| `weeklyHours` | 7 elenchi di fasce `{start, end}` | Da lunedì a domenica. Elenco vuoto = chiuso. Al massimo 4 fasce al giorno, in ordine, senza sovrapposizioni |
| `slotStepMinutes` | numero | Ogni quanto può iniziare un appuntamento |
| `minAdvanceMinutes`, `cancellationNoticeMinutes` | numero | Per i clienti: anticipo minimo, preavviso per spostare o disdire |
| `bookingHorizonDays`, `maxFutureBookingsPerClient` | numero | Per i clienti: fin dove si prenota, quanti appuntamenti insieme |
| `noShowLimit` | numero, facoltativo | Dopo quante assenze si prenota solo chiamando. Zero o assente: mai |
| `reminderHours` | numero, facoltativo | Quanto prima parte il promemoria. Zero: nessuno. Assente: 24 |
| `bookingEnabled` | vero/falso, facoltativo | Vero quando i clienti possono registrarsi e prenotare |
| `legalName`, `vatNumber`, `privacyEmail` | testo, facoltativi | Chi risponde dei dati: compaiono nell'informativa |
| `retentionMonths` | numero, facoltativo | Dopo quanti mesi senza appuntamenti una scheda va nel cestino. Assente: mai |

### `services`

| Campo | Tipo | Note |
| --- | --- | --- |
| `name` | testo | |
| `durationMinutes` | numero | |
| `priceCents` | numero, facoltativo | In centesimi. Assente finché il prezzo non è deciso |
| `active` | vero/falso | Un servizio non si cancella, si disattiva: gli appuntamenti passati continuano a mostrarlo |
| `sortOrder` | numero | Ordine in cui compare |

### `clients`

| Campo | Tipo | Note |
| --- | --- | --- |
| `name` | testo | |
| `phone` | testo | Formato internazionale (`+39…`), oppure vuoto. Milo non può scrivere lo stesso numero su due schede; chi si registra può farne nascere una seconda, da unire |
| `email` | testo, facoltativo | |
| `notes` | testo, facoltativo | |
| `noShowCount` | numero | Quante volte non si è presentato. Lo aggiorna il server quando cambia lo stato di un appuntamento |
| `searchText` | testo | Calcolato: nome senza accenti in minuscolo, il numero, e le sue ultime cifre. Serve alla ricerca e all'ordine alfabetico |
| `userId` | testo, facoltativo | L'utente di Better Auth, se il cliente ha un account |
| `bookingBlocked` | vero/falso, facoltativo | Milo ha deciso che prenota solo chiamando |
| `remindersOff` | vero/falso, facoltativo | Il cliente non vuole promemoria |
| `privacyAcceptedAt`, `privacyVersion` | facoltativi | Quando ha confermato di aver letto l'informativa, e quale |

I campi del cliente con un account stanno sulla scheda e non in una tabella a parte: ogni sua chiamata trova tutto con una lettura sola.

Indici `by_phone`, `by_email`, `by_userId`, `by_searchText`, più l'indice di ricerca `search` su `searchText`.

La rubrica arriva a pagine di 40 schede, in ordine alfabetico o per ricerca, e ne carica altre scorrendo. Se cambia il modo di calcolare `searchText`, le schede già salvate si aggiornano con `npx convex run setup:reindexClients`.

### `appointments`

| Campo | Tipo | Note |
| --- | --- | --- |
| `clientId` | riferimento a `clients` | |
| `serviceId` | riferimento a `services` | |
| `start`, `end` | istante | Fine esclusa. La fine si calcola dalla durata del servizio al momento del salvataggio |
| `status` | vedi sotto | |
| `source` | `'staff'` o `'app'` | Chi l'ha creato: Milo o il cliente |
| `notes` | testo, facoltativo | Al massimo 500 caratteri |
| `told` | oggetto, facoltativo | Ultima cosa detta per email al cliente (stato, orario, quando) |
| `remindedStart` | istante, facoltativo | L'orario per cui è già partito il promemoria |

Indici `by_start` (agenda) e `by_client_start` (storico del cliente).

Stati:

| Stato | Significato | Occupa l'orario |
| --- | --- | --- |
| `confirmed` | In agenda | Sì |
| `completed` | Fatto | Sì |
| `no_show` | Il cliente non si è presentato | Sì |
| `cancelled_by_shop` | Disdetto da Milo | No |
| `cancelled_by_client` | Disdetto dal cliente | No |

Un appuntamento disdetto resta nel database: compare nello storico del cliente, non in agenda.

### `blocks`

Periodi in cui non si prende nessuno.

| Campo | Tipo | Note |
| --- | --- | --- |
| `start`, `end` | istante | Al massimo un anno |
| `allDay` | vero/falso | Vero per le chiusure a giornate intere |
| `reason` | testo, facoltativo | Al massimo 80 caratteri |

Indici `by_end` (elenco delle chiusure non finite) e `by_allDay_end`: l'agenda cerca a parte le chiusure lunghe, che sono poche, senza rileggere tutti i blocchi dell'anno.

### `trash`

Il cestino: una scheda eliminata con i suoi appuntamenti, in un documento solo.

| Campo | Tipo | Note |
| --- | --- | --- |
| `clientId` | testo | L'identificativo che la scheda aveva in `clients`: lo usa il registro |
| `deletedAt` | istante | Dopo 30 giorni (`TRASH_DAYS`) il documento viene cancellato da solo |
| `client` | oggetto | Nome, telefono, email, note, assenze |
| `appointments` | elenco | Gli appuntamenti com'erano, al massimo 1000 |

Indici `by_deletedAt` (scadenza), `by_clientId` (registro) e `by_userId` (un cliente nel cestino che prova a entrare). Riprendendo una scheda, un appuntamento futuro il cui orario nel frattempo è stato dato a un altro torna come disdetto. Se il suo numero di telefono adesso è di un'altra scheda, il server rifiuta e dice quale.

### `auditLog`

Il registro delle attività. Il momento è `_creationTime`.

| Campo | Tipo | Note |
| --- | --- | --- |
| `actor` | testo | Il nome di chi ha agito; `Sistema` per le pulizie automatiche e le sospensioni |
| `action` | testo | Per esempio `appointment.move`, `client.trash`, `auth.sign_in`. L'elenco è in `convex/lib/audit.ts` |
| `clientId` | testo, facoltativo | Il cliente coinvolto. Il nome non si salva: si legge dalla scheda quando si mostra il registro |
| `details` | oggetto, facoltativo | Orari, stati, nomi dei campi cambiati. Mai nomi, telefoni o testi scritti a mano |

Indice `by_clientId`. Le righe si cancellano da sole dopo 365 giorni.

### `signInFailures`

I tentativi di accesso sbagliati, per la sospensione dopo 5 errori (`convex/signInGuard.ts`).

| Campo | Tipo | Note |
| --- | --- | --- |
| `key` | testo | Impronta SHA-256 dell'email: l'email in chiaro non si salva |
| `count`, `since` | numero, istante | Errori della serie in corso e quando è cominciata |
| `lockedUntil` | istante, facoltativo | Fino a quando l'accesso è sospeso |
| `notified` | vero/falso, facoltativo | La sospensione è già nel registro |
| `updatedAt` | istante | Dopo un giorno senza novità la riga viene cancellata |

Indici `by_key` e `by_updatedAt`.

### `limits`

Contatori contro gli abusi (`convex/lib/limits.ts`): codici per indirizzo e in totale, registrazioni, prenotazioni e modifiche di un cliente in un giorno. `key` non contiene indirizzi in chiaro, `count` conta fra `since` e `until`; scaduto il periodo la riga si cancella. Indici `by_key` e `by_until`.

### `restrictions`

Chi ha cancellato l'account mentre poteva prenotare solo chiamando (`convex/lib/accounts.ts`). Registrandosi di nuovo con la stessa email, blocco e assenze passano sulla scheda nuova e la riga sparisce.

| Campo | Tipo | Note |
| --- | --- | --- |
| `key` | testo | Impronta SHA-256 dell'email |
| `bookingBlocked`, `noShowCount` | vero/falso, numero | Com'erano alla cancellazione |
| `until` | istante | Dopo 180 giorni (`RESTRICTION_KEEP_DAYS`) la riga viene cancellata |

Indici `by_key` e `by_until`.

### Tabelle dell'accesso

Utenti, sessioni, password (solo l'hash, mai in chiaro), chiavi della verifica in due passaggi (cifrate) e limiti sui tentativi stanno in tabelle separate, gestite dal componente Better Auth di Convex (`user`, `session`, `account`, `verification`, `twoFactor`, `jwks`, `rateLimit`). Il codice dell'app non le legge e non le scrive direttamente: ci passa solo attraverso Better Auth.

## Regole che il server fa rispettare

- Due appuntamenti che occupano l'orario non si sovrappongono mai.
- Un appuntamento dura al massimo 8 ore.
- Eliminare un cliente lo sposta nel cestino con tutti i suoi appuntamenti: in agenda e in rubrica non c'è più, per 30 giorni si può riprendere.
- Ogni modifica scrive una riga nel registro, nella stessa transazione.
- Il contatore delle assenze segue lo stato degli appuntamenti: sale segnando «non presentato», scende se si torna indietro.
- Ogni testo ha una lunghezza massima e ogni numero un intervallo ammesso; i controlli sono nelle singole funzioni.

## Quanto ci mette

Ogni lettura parte da un indice e ha un tetto: quanto legge dipende da ciò che mostra, non da quanto è pieno il database. Tempi mediani di una chiamata completa, con il controllo dell'accesso, su un server Convex locale (25 dicembre 2026):

| Lettura | 5 clienti | 5.000 clienti, 20.000 appuntamenti |
| --- | --- | --- |
| Agenda, una settimana | 31 ms | 36 ms |
| Rubrica, prima pagina | 30 ms | 36 ms |
| Rubrica, ricerca per nome | 34 ms | 36 ms |
| Scheda di un cliente con lo storico | 34 ms | 36 ms |
| Orari liberi, una settimana | 34 ms | 35 ms |

Sul server vero si aggiunge il viaggio in rete. Per tenerla così: niente `.collect()` su tabelle che crescono, niente `Date.now()` nelle query (toglie la cache a Convex), l'ora di adesso la passa l'app arrotondata.

## Limiti di questa versione

- L'agenda legge al massimo 62 giorni per volta (l'app ne chiede 7).
- L'elenco delle chiusure mostra le prime 200 non finite.
- Lo storico nella scheda del cliente mostra gli ultimi 50 appuntamenti.
- `reindexClients` lavora in una volta sola: va bene fino a qualche migliaio di schede.
- Una scheda si può eliminare o esportare finché ha al massimo 1000 appuntamenti.
- Il cestino mostra le 100 schede eliminate più di recente.

Sono misure larghe per un negozio con un solo operatore; se servisse di più si passa alla paginazione.

## Pulizie automatiche

`convex/crons.ts` lancia alle 2 UTC:

- ogni notte: cestino oltre 30 giorni, registro oltre 365, tentativi di accesso fermi da un giorno, sessioni e codici scaduti, blocchi di ex clienti oltre 180;
- ogni lunedì: account mai confermati (dopo 7 giorni) o senza profilo (dopo 30), e schede senza appuntamenti da più di `retentionMonths`, che passano nel cestino.

Ogni 15 minuti partono i promemoria.

## Dati di esempio

`npx convex run setup:seedDemo` crea dieci clienti inventati e due settimane di appuntamenti. Funziona solo su un database senza clienti, così non si mescola mai ai dati veri.

## Backup

Convex conserva i dati in modo affidabile, ma un backup serve contro gli errori umani. Sul piano gratuito:

- dalla dashboard di Convex si fa un backup a mano («Backup Now»), che resta disponibile 7 giorni; se ne possono tenere due per volta;
- da terminale, `npx convex export --path <cartella>` scarica tutto in un file.

I backup programmati (giornalieri o settimanali) richiedono il piano a pagamento. **Prima che Milo ci metta i dati veri va deciso** se fare un'esportazione periodica a mano o passare al piano a pagamento. In ogni caso conviene un backup prima di ogni modifica allo schema.

## Cambiare lo schema

Convex rifiuta uno schema che non corrisponde ai dati già salvati. Per aggiungere un campo: prima lo si aggiunge come facoltativo, poi si aggiornano i documenti esistenti con una funzione in `convex/setup.ts`, infine lo si rende obbligatorio.
