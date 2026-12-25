# Revisione del piano e decisioni

Prima di scrivere codice il piano (PRD v0.2) è stato riletto con due domande: da dove conviene partire, e cosa può andare storto. Qui c'è il risultato: cosa è stato costruito, dove ci si è scostati dal PRD e perché, e cosa resta da verificare.

## Le due fasi

Prima l'app che usa **solo Milo**, al posto dell'agenda del telefono (v0). Poi, sulla stessa base, la **prenotazione da parte dei clienti** (v1, dicembre 2026).

## Requisiti del PRD coperti

| Requisito | Stato |
| --- | --- |
| A1 Vista giorno, con tocco per chiamare | Fatto |
| A2 Vista settimana | Fatto |
| A3 Aggiornamento in tempo reale | Fatto |
| A4 Inserimento rapido | Fatto |
| A5 Spostare e disdire | Fatto, con email a chi ha un account |
| A6 Non presentato, con contatore | Fatto |
| A7 Scheda cliente con storico e note | Fatto |
| B1 Blocco con tocco lungo | Fatto |
| B2 Ferie da data a data, con motivo | Fatto |
| B3 Elenco degli appuntamenti coinvolti | Fatto: chiede se disdirli. Chi ha un account riceve un'email, gli altri li chiama Milo |
| S1–S4 Impostazioni | Fatto |
| P1–P8 Prenotazione, D1–D5 disdetta e spostamento | Fatto, con email e password invece dell'accesso senza password (vedi sotto) |
| R1, R4–R6 Promemoria | Fatto, per email |

Non ancora fatti: lista d'attesa (P9), secondo promemoria (R2), WhatsApp e SMS, che si pagano (R3); notifiche push ai clienti (R3) e a Milo (A8), che chiedono gli account Apple e Google e un'app installata; blocchi ricorrenti (B4), riepilogo del mattino (A9), Google Calendar (A10). Il giorno di chiusura settimanale si imposta già dagli orari di apertura.

Aggiunti dopo la prima versione, fuori dal PRD, perché un'agenda con i dati dei clienti ne ha bisogno prima di essere usata davvero: verifica in due passaggi, accesso sospeso dopo troppi errori, cambio password dall'app, registro delle attività, cestino, esportazione dei dati di un cliente.

## Dove ci si è scostati dal PRD

**Il telefono del cliente è facoltativo quando inserisce Milo.** Il PRD lo vuole obbligatorio. Al telefono o in negozio Milo spesso ha solo un nome, e obbligarlo a chiedere il numero rallenterebbe proprio l'inserimento rapido. Resterà obbligatorio per chi prenota da solo.

**Gli avvisi arrivano solo a chi ha un account.** Un cliente scritto a mano da Milo va avvisato da lui: l'app glielo ricorda quando disdice.

**Email e password, non accesso senza password.** Bubi ha chiesto gestione e recupero della password (25 dicembre 2026). I codici per email servono comunque, per confermare l'indirizzo e per il recupero.

**Sul web la sessione sta in `localStorage`, non in un cookie `httpOnly`.** Il PRD chiede il cookie. L'app web e Convex stanno su due domini diversi, e i browser bloccano i cookie di terze parti: il metodo previsto da Convex + Better Auth per questo caso salva la sessione nel browser. Su iPhone e Android invece sta nel portachiavi del telefono. Il rischio e come ridurlo sono in [SECURITY.md](SECURITY.md).

**Niente aggiornamento ottimistico.** Il PRD lo chiede per la velocità. Ogni salvataggio aspetta la risposta del server, che di norma arriva in una frazione di secondo: così un orario rifiutato (già occupato, fuori orario) non compare per un attimo in agenda per poi sparire. Si può aggiungere dove servisse.

## Scelte prese

- **Chi può fare cosa lo decide il server.** Ogni funzione controlla a ogni chiamata che chi chiama sia nella tabella `staff`. L'app non decide mai da sola.
- **Due appuntamenti non si sovrappongono mai**, nemmeno se Milo insiste. Orari di chiusura e blocchi invece si possono superare, dopo una conferma: è lui a decidere se prendere qualcuno alle otto di sera.
- **Una sola app per tutti.** Milo e i clienti scaricano la stessa: le schermate le decide il ruolo, i dati il server.
- **Prima l'orario, poi l'account.** Si vedono gli orari liberi senza registrarsi: chiedere i dati prima di mostrare qualcosa fa scappare le persone.
- **Chi si registra non si aggancia da solo a una scheda con lo stesso numero.** Il numero non è verificato (gli SMS costano): decide Milo.
- **Le prenotazioni nascono chiuse** e non si aprono finché mancano titolare, contatto e tempo di conservazione, o finché le email non partono.
- **Il cliente non sa perché il negozio è chiuso**: vede solo che non ci sono orari.
- **Un solo operatore.** Niente poltrone o collaboratori (domanda aperta n. 4 del PRD). Aggiungerli significa una colonna in più nelle tabelle e nell'agenda.
- **Fuso orario calcolato in casa.** Gli orari si salvano in UTC e si convertono con un modulo proprio che conosce la regola europea dell'ora legale, invece di affidarsi al telefono: il risultato è identico su server, browser, iPhone e Android. I test lo confrontano con il database dei fusi di Node.
- **Eliminare un cliente lo mette nel cestino** con tutto il suo storico, per 30 giorni; poi sparisce da solo. Il diritto alla cancellazione del GDPR resta intero: «Cancella per sempre» lo fa subito, e nel registro non rimane il nome.
- **Le azioni pesanti si confermano tenendo premuto**, non con una finestra «Sei sicuro?» che si chiude senza leggerla: disdire, eliminare una scheda, cancellare per sempre, scollegare i dispositivi, spegnere la verifica in due passaggi. Chi non può tenere premuto tocca due volte. **Dove si può tornare indietro, subito dopo c'è «Annulla»** nell'avviso in basso: un appuntamento disdetto o segnato per sbaglio, una scheda eliminata, una chiusura tolta. L'unica finestra di conferma rimasta è quella per uscire dall'account.
- **Nessun doppione da doppio tocco.** Convex applica ogni salvataggio una volta sola anche se la rete lo rimanda. Contro il dito che tocca due volte, i pulsanti si spengono mentre salvano e il server rifiuta una chiusura identica a una che c'è già. Una tabella di chiavi per riconoscere le richieste ripetute sarebbe stata un doppione di ciò che Convex fa già.
- **Secondo passaggio con un'app di autenticazione**, non via SMS o email: non dipende da nessun servizio esterno. La chiave si copia o si apre con un tocco; niente codice QR, che servirebbe solo a chi configura da un secondo schermo.
- **Il registro non contiene dati personali.** Indica il cliente con il suo identificativo e legge il nome al momento di mostrarlo: così cancellare una scheda non lascia tracce da ripulire.
- **Nessun backup automatico su GitHub.** Finché il repository è pubblico, un'esportazione caricata lì metterebbe in piazza i dati dei clienti.
- **I moduli si aprono a tutto schermo**, non come foglio parziale: su iPhone il foglio ha margini e calcoli per la tastiera diversi dal resto dell'app, che da qui non si potevano provare.
- **Valori di partenza segnaposto**: quattro servizi senza prezzo, aperto da lunedì a sabato 9–13 e 15–19:30. Si cambiano dalle Impostazioni.

## Linguaggio visivo

I valori stanno tutti in `src/theme/index.ts`; qui c'è il perché. La regola è una: ogni scelta è voluta, nessuna è quella che esce da sola.

- **Colori.** Carta crema `#faf3e1`, inchiostro `#222222`, un solo accento arancione `#ff6d1f`, verde `#2d5a4a` per ciò che è andato a buon fine. Le schede sono di un bianco caldo (`#fffcf5`), non bianco puro. Il «cotone» `#f5e7c6` fa da fondo a ciò che sta sotto: orari di chiusura, selettori, righe premute. L'arancione scritto su crema usa una variante più scura (`#c24f0e`), che si legge.
- **Caratteri.** Titoli in Fraunces, con le grazie, da insegna di bottega. Tutto il resto in Instrument Sans, con le cifre a larghezza fissa perché gli orari restino in colonna. Sulle schermate vere sono stati provati anche Bricolage Grotesque con Hanken Grotesk (più moderno, più anonimo) e Barlow Condensed con Barlow (compatto, sportivo). È la scelta che cambia di più il carattere dell'app e va fatta vedere a Milo: cambiarla vuol dire due pacchetti e le prime righe del tema.
- **Angoli.** Il raggio dice a cosa serve un elemento: 8 i riquadri dell'agenda, 12 ciò in cui si scrive o si sceglie, 18 ciò che contiene, 26 ciò che si apre sopra la schermata, pillola ciò che avvia un'azione.
- **Movimento.** Fa capire cosa è successo e dura poco: un pulsante si rimpicciolisce sotto il dito, l'evidenziazione scivola da una voce all'altra, cambiando giorno il contenuto entra dal lato verso cui si va, gli avvisi compaiono in dissolvenza. Mentre i dati arrivano si vede la sagoma della schermata, non una rotellina. Con «riduci movimento» attivo sul telefono non si muove nulla. Nel browser gli elementi rispondono al passaggio del mouse.
- **Vibrazioni.** Sei, una per tipo di evento: tocco, scelta, pressione lunga riconosciuta, salvato, attenzione, errore.
- **Barra in basso.** La voce attiva si allarga in una pillola con icona e nome; le altre restano icone.
- **Tenute apposta.** La barra colorata a sinistra degli appuntamenti: scorrendo la giornata è il modo più rapido per leggere lo stato (arancione preso, verde fatto, rosso non presentato). Le icone Lucide: sono poche e passano tutte da `src/components/icons.ts`, quindi sostituirle è cambiare un file.

## Cosa può andare storto

| Rischio | Cosa è stato fatto |
| --- | --- |
| Due appuntamenti sullo stesso orario | Il controllo avviene nella stessa transazione che salva; test dedicati |
| Orari sbagliati al cambio dell'ora | Modulo proprio per il fuso, provato sui giorni di cambio e su anni diversi |
| Milo dimentica la password | «Password dimenticata», con un codice per email; senza email, `setup:setPassword` da terminale |
| Telefono perso o rubato | Da un altro dispositivo, «Scollega gli altri dispositivi» nelle Impostazioni; oppure lo stesso comando, che chiude tutte le sessioni. L'effetto è immediato: il telefono perso torna alla schermata di accesso. Se lì c'era anche l'app dei codici: un codice di riserva, o `setup:resetTwoFactor` |
| Qualcuno prova a indovinare la password | Accesso sospeso dopo 5 errori, password rubate rifiutate, verifica in due passaggi. Accessi riusciti e sospensioni finiscono nel registro |
| La rete cade in negozio | L'agenda resta a schermo, compare un avviso, i salvataggi partono da soli quando torna. La sessione non si perde |
| Dati cancellati per sbaglio | «Annulla» subito dopo, cestino per 30 giorni, pressione lunga su ciò che non si recupera. Contro un guasto serve comunque un backup, da decidere prima del lancio ([DATABASE.md](DATABASE.md#backup)) |
| Una modifica rompe ciò che funzionava | Controlli automatici su GitHub a ogni modifica caricata; prove nel browser sui percorsi principali (`npm run e2e`) |
| Le librerie cambiano in fretta | Versioni fissate; `AGENTS.md` obbliga a leggere la documentazione della versione installata prima di toccare Expo o Convex |
| L'app non si compila per i telefoni | È successo: una libreria per l'accesso portava codice che il motore di React Native rifiuta. Corretto in `metro.config.js`; il comando di verifica è nel README |
| Costi | Tutto sul piano gratuito di Convex; email sul piano gratuito di Resend, 100 al giorno. Il dominio si paga (una decina di euro l'anno) |

## Da verificare sul telefono

Il pacchetto per iPhone e Android si compila, ma da dove è stata scritta l'app non c'era un telefono: tutte le prove sono state fatte nel browser. Alla prima apertura con Expo Go conviene guardare, in ordine:

1. **Accesso**: entrare, chiudere l'app del tutto, riaprirla. Si deve restare dentro. Serve `ALLOW_EXPO_GO` impostata a `true` sul server di sviluppo.
2. **Margini**: titoli sotto la tacca o l'orologio, pulsanti sopra la barra in basso. Soprattutto nei moduli a tutto schermo.
3. **Tastiera**: aprendo un modulo e scrivendo una nota, il pulsante «Salva» deve restare visibile sopra la tastiera.
4. **Chiamata**: toccare il telefono di un cliente apre il tastierino.
5. **Tocco lungo** su un orario dell'agenda: apre «Nuova chiusura».
6. **Modalità aereo**: dopo qualche secondo compare «Senza connessione». Salvando una nota e togliendo la modalità aereo, il salvataggio parte da solo.
7. **Android**: il tasto indietro chiude i moduli; niente contenuti sotto le barre di sistema.
8. **Caratteri**: i titoli devono avere le grazie. Se compaiono nel carattere del telefono, i file non sono stati caricati.
9. **Vibrazioni**: un colpo leggero sui pulsanti principali, uno diverso cambiando scheda o giorno. Con le vibrazioni spente nel telefono non deve cambiare altro.
10. **Tenere premuto** su «Disdici» o «Elimina cliente»: la barra si riempie in circa un secondo e l'azione parte. Lasciando prima non succede nulla.
11. **Condivisione**: «Esporta i dati» nella scheda di un cliente e «Salva o condividi i codici» dopo aver attivato la verifica in due passaggi aprono il foglio di condivisione del telefono.
12. **Verifica in due passaggi**: «Apri l'app di autenticazione» deve aprire l'app dei codici, se ce n'è una installata.
13. **Riduci movimento** attivo nelle impostazioni del telefono: l'app funziona uguale, senza animazioni.
14. **Prenotare da cliente**: registrarsi, incollare il codice dalla posta (l'iPhone può proporlo da solo), prenotare, chiudere e riaprire l'app: deve aprirsi sui propri appuntamenti.

## Domande ancora aperte

Sono quelle del PRD (capitolo 11). Per questa versione contano soprattutto: servizi, durate e prezzi; orari; indirizzo e telefono del negozio; se lavora da solo; a chi intestare gli account Apple e Google; nome e icona dell'app.
