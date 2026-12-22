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
| `minAdvanceMinutes` | numero | Regola per i clienti (v1) |
| `cancellationNoticeMinutes` | numero | Regola per i clienti (v1) |
| `bookingHorizonDays` | numero | Regola per i clienti (v1) |
| `maxFutureBookingsPerClient` | numero | Regola per i clienti (v1) |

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
| `phone` | testo | Formato internazionale (`+39…`), oppure vuoto. Lo stesso numero non può stare su due schede |
| `email` | testo, facoltativo | |
| `notes` | testo, facoltativo | |
| `noShowCount` | numero | Quante volte non si è presentato. Lo aggiorna il server quando cambia lo stato di un appuntamento |
| `searchText` | testo | Calcolato: nome senza accenti in minuscolo, il numero, e le sue ultime cifre. Serve alla ricerca e all'ordine alfabetico |

Indici `by_phone`, `by_searchText`, più l'indice di ricerca `search` su `searchText`.

La rubrica arriva a pagine di 40 schede, in ordine alfabetico o per ricerca, e ne carica altre scorrendo. Se cambia il modo di calcolare `searchText`, le schede già salvate si aggiornano con `npx convex run setup:reindexClients`.

### `appointments`

| Campo | Tipo | Note |
| --- | --- | --- |
| `clientId` | riferimento a `clients` | |
| `serviceId` | riferimento a `services` | |
| `start`, `end` | istante | Fine esclusa. La fine si calcola dalla durata del servizio al momento del salvataggio |
| `status` | vedi sotto | |
| `source` | `'staff'` o `'app'` | Chi l'ha creato. `'app'` arriva con la v1 |
| `notes` | testo, facoltativo | Al massimo 500 caratteri |

Indici `by_start` (agenda) e `by_client_start` (storico del cliente).

Stati:

| Stato | Significato | Occupa l'orario |
| --- | --- | --- |
| `confirmed` | In agenda | Sì |
| `completed` | Fatto | Sì |
| `no_show` | Il cliente non si è presentato | Sì |
| `cancelled_by_shop` | Disdetto da Milo | No |
| `cancelled_by_client` | Disdetto dal cliente (v1) | No |

Un appuntamento disdetto resta nel database: compare nello storico del cliente, non in agenda.

### `blocks`

Periodi in cui non si prende nessuno.

| Campo | Tipo | Note |
| --- | --- | --- |
| `start`, `end` | istante | Al massimo un anno |
| `allDay` | vero/falso | Vero per le chiusure a giornate intere |
| `reason` | testo, facoltativo | Al massimo 80 caratteri |

Indice `by_end`: l'elenco delle chiusure mostra quelle non ancora finite.

### `trash`

Il cestino: una scheda eliminata con i suoi appuntamenti, in un documento solo.

| Campo | Tipo | Note |
| --- | --- | --- |
| `clientId` | testo | L'identificativo che la scheda aveva in `clients`: lo usa il registro |
| `deletedAt` | istante | Dopo 30 giorni (`TRASH_DAYS`) il documento viene cancellato da solo |
| `client` | oggetto | Nome, telefono, email, note, assenze |
| `appointments` | elenco | Gli appuntamenti com'erano, al massimo 1000 |

Indici `by_deletedAt` (scadenza) e `by_clientId` (registro). Riprendendo una scheda, un appuntamento futuro il cui orario nel frattempo è stato dato a un altro torna come disdetto. Se il suo numero di telefono adesso è di un'altra scheda, il server rifiuta e dice quale.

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

### Tabelle dell'accesso

Utenti, sessioni, password (solo l'hash, mai in chiaro), chiavi della verifica in due passaggi (cifrate) e limiti sui tentativi stanno in tabelle separate, gestite dal componente Better Auth di Convex (`user`, `session`, `account`, `verification`, `twoFactor`, `jwks`, `rateLimit`). Il codice dell'app non le legge e non le scrive direttamente: ci passa solo attraverso Better Auth.

## Regole che il server fa rispettare

- Due appuntamenti che occupano l'orario non si sovrappongono mai.
- Un appuntamento dura al massimo 8 ore.
- Eliminare un cliente lo sposta nel cestino con tutti i suoi appuntamenti: in agenda e in rubrica non c'è più, per 30 giorni si può riprendere.
- Ogni modifica scrive una riga nel registro, nella stessa transazione.
- Il contatore delle assenze segue lo stato degli appuntamenti: sale segnando «non presentato», scende se si torna indietro.
- Ogni testo ha una lunghezza massima e ogni numero un intervallo ammesso; i controlli sono nelle singole funzioni.

## Limiti di questa versione

- L'agenda legge al massimo 62 giorni per volta (l'app ne chiede 7).
- L'elenco delle chiusure mostra le prime 200 non finite.
- Lo storico nella scheda del cliente mostra gli ultimi 50 appuntamenti.
- `reindexClients` lavora in una volta sola: va bene fino a qualche migliaio di schede.
- Una scheda si può eliminare o esportare finché ha al massimo 1000 appuntamenti.
- Il cestino mostra le 100 schede eliminate più di recente.

Sono misure larghe per un negozio con un solo operatore; se servisse di più si passa alla paginazione.

## Pulizie automatiche

`convex/crons.ts` lancia ogni notte, alle 2 UTC, tre funzioni: svuota dal cestino le schede più vecchie di 30 giorni, toglie dal registro le righe più vecchie di 365 giorni, dimentica i tentativi di accesso fermi da più di un giorno.

## Dati di esempio

`npx convex run setup:seedDemo` crea dieci clienti inventati e due settimane di appuntamenti. Funziona solo su un database senza clienti, così non si mescola mai ai dati veri.

## Backup

Convex conserva i dati in modo affidabile, ma un backup serve contro gli errori umani. Sul piano gratuito:

- dalla dashboard di Convex si fa un backup a mano («Backup Now»), che resta disponibile 7 giorni; se ne possono tenere due per volta;
- da terminale, `npx convex export --path <cartella>` scarica tutto in un file.

I backup programmati (giornalieri o settimanali) richiedono il piano a pagamento. **Prima che Milo ci metta i dati veri va deciso** se fare un'esportazione periodica a mano o passare al piano a pagamento. In ogni caso conviene un backup prima di ogni modifica allo schema.

## Cambiare lo schema

Convex rifiuta uno schema che non corrisponde ai dati già salvati. Per aggiungere un campo: prima lo si aggiunge come facoltativo, poi si aggiornano i documenti esistenti con una funzione in `convex/setup.ts`, infine lo si rende obbligatorio.
