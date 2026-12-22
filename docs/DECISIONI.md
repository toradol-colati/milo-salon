# Revisione del piano e decisioni

Prima di scrivere codice il piano (PRD v0.2) è stato riletto con due domande: da dove conviene partire, e cosa può andare storto. Qui c'è il risultato: cosa è stato costruito, dove ci si è scostati dal PRD e perché, e cosa resta da verificare.

## Da dove si parte

Si parte dalla fase «v0 – prova» del PRD: l'app che usa **solo Milo**, al posto dell'agenda del telefono. Agenda, inserimento a mano, chiusure, rubrica, impostazioni.

La prenotazione da parte dei clienti (v1) è la parte più delicata: accesso senza password, pagina pubblica, promemoria, regole contro gli abusi. Ha senso costruirla quando Milo ha confermato che l'agenda gli piace e ha risposto alle domande aperte. La base è già pronta ad accoglierla:

- ogni appuntamento ha un'**origine** (`staff` oggi, `app` domani) e lo stato `cancelled_by_client` esiste già;
- le **regole per i clienti** (anticipo minimo, preavviso di disdetta, orizzonte, limite di prenotazioni) si impostano già dalle Impostazioni, anche se per ora non hanno effetto;
- il calcolo degli **orari liberi** e il controllo delle sovrapposizioni stanno in `shared/` e nel server, non nelle schermate: la pagina di prenotazione userà le stesse funzioni.

## Requisiti del PRD coperti

| Requisito | Stato |
| --- | --- |
| A1 Vista giorno, con tocco per chiamare | Fatto |
| A2 Vista settimana | Fatto |
| A3 Aggiornamento in tempo reale | Fatto |
| A4 Inserimento rapido | Fatto |
| A5 Spostare e disdire | Fatto, **senza** avviso automatico al cliente (vedi sotto) |
| A6 Non presentato, con contatore | Fatto |
| A7 Scheda cliente con storico e note | Fatto |
| B1 Blocco con tocco lungo | Fatto |
| B2 Ferie da data a data, con motivo | Fatto |
| B3 Elenco degli appuntamenti coinvolti | Fatto: chiede se disdirli. Avvisare i clienti resta a Milo (un tocco sul nome per chiamare) |
| S1–S4 Impostazioni | Fatto |

Rimandati alla v1 perché senza clienti nell'app non hanno ancora senso: notifiche a Milo (A8), promemoria (R1–R6), tutta la prenotazione (P1–P9) e la disdetta da parte del cliente (D1–D5). Rimandati per tenere piccola la prima versione: blocchi ricorrenti (B4), riepilogo del mattino (A9), Google Calendar (A10). Il giorno di chiusura settimanale si imposta già dagli orari di apertura.

## Dove ci si è scostati dal PRD

**Il telefono del cliente è facoltativo quando inserisce Milo.** Il PRD lo vuole obbligatorio. Al telefono o in negozio Milo spesso ha solo un nome, e obbligarlo a chiedere il numero rallenterebbe proprio l'inserimento rapido. Resterà obbligatorio per chi prenota da solo.

**Nessun avviso automatico al cliente.** In v0 non esiste ancora un canale per i messaggi (email, push, WhatsApp). Spostare o disdire cambia l'agenda e basta.

**Sul web la sessione sta in `localStorage`, non in un cookie `httpOnly`.** Il PRD chiede il cookie. L'app web e Convex stanno su due domini diversi, e i browser bloccano i cookie di terze parti: il metodo previsto da Convex + Better Auth per questo caso salva la sessione nel browser. Su iPhone e Android invece sta nel portachiavi del telefono. Il rischio e come ridurlo sono in [SECURITY.md](SECURITY.md); va rivisto prima di aprire la versione web ai clienti.

**Niente registrazione dall'app.** Il PRD non lo dice, ma in v0 l'unico utente è Milo: una schermata «crea account» sarebbe solo una porta in più. Gli account si creano da terminale.

**Niente aggiornamento ottimistico.** Il PRD lo chiede per la velocità. Ogni salvataggio aspetta la risposta del server, che di norma arriva in una frazione di secondo: così un orario rifiutato (già occupato, fuori orario) non compare per un attimo in agenda per poi sparire. Si può aggiungere dove servisse.

## Scelte prese

- **Chi può fare cosa lo decide il server.** Ogni funzione controlla a ogni chiamata che chi chiama sia nella tabella `staff`. L'app non decide mai da sola.
- **Due appuntamenti non si sovrappongono mai**, nemmeno se Milo insiste. Orari di chiusura e blocchi invece si possono superare, dopo una conferma: è lui a decidere se prendere qualcuno alle otto di sera.
- **Un solo operatore.** Niente poltrone o collaboratori (domanda aperta n. 4 del PRD). Aggiungerli significa una colonna in più nelle tabelle e nell'agenda.
- **Fuso orario calcolato in casa.** Gli orari si salvano in UTC e si convertono con un modulo proprio che conosce la regola europea dell'ora legale, invece di affidarsi al telefono: il risultato è identico su server, browser, iPhone e Android. I test lo confrontano con il database dei fusi di Node.
- **Cancellare un cliente cancella anche il suo storico.** È il diritto alla cancellazione del GDPR, e chiede conferma.
- **I moduli si aprono a tutto schermo**, non come foglio parziale: su iPhone il foglio ha margini e calcoli per la tastiera diversi dal resto dell'app, che da qui non si potevano provare.
- **Valori di partenza segnaposto**: quattro servizi senza prezzo, aperto da lunedì a sabato 9–13 e 15–19:30. Si cambiano dalle Impostazioni.

## Cosa può andare storto

| Rischio | Cosa è stato fatto |
| --- | --- |
| Due appuntamenti sullo stesso orario | Il controllo avviene nella stessa transazione che salva; test dedicati |
| Orari sbagliati al cambio dell'ora | Modulo proprio per il fuso, provato sui giorni di cambio e su anni diversi |
| Milo dimentica la password | `setup:setPassword` da terminale. Il recupero via email arriva con la v1 |
| Telefono perso o rubato | Lo stesso comando chiude tutte le sessioni aperte |
| La rete cade in negozio | L'agenda resta a schermo, compare un avviso, i salvataggi partono da soli quando torna. La sessione non si perde |
| Dati cancellati per sbaglio | Conferma su ogni azione che cancella. Prima del lancio va deciso come fare i backup ([DATABASE.md](DATABASE.md#backup)) |
| Le librerie cambiano in fretta | Versioni fissate; `AGENTS.md` obbliga a leggere la documentazione della versione installata prima di toccare Expo o Convex |
| L'app non si compila per i telefoni | È successo: una libreria per l'accesso portava codice che il motore di React Native rifiuta. Corretto in `metro.config.js`; il comando di verifica è nel README |
| Costi | Tutto sul piano gratuito di Convex; nessun servizio a pagamento in v0 |

## Da verificare sul telefono

Il pacchetto per iPhone e Android si compila, ma da dove è stata scritta l'app non c'era un telefono: tutte le prove sono state fatte nel browser. Alla prima apertura con Expo Go conviene guardare, in ordine:

1. **Accesso**: entrare, chiudere l'app del tutto, riaprirla. Si deve restare dentro. Serve `ALLOW_EXPO_GO` impostata a `true` sul server di sviluppo.
2. **Margini**: titoli sotto la tacca o l'orologio, pulsanti sopra la barra in basso. Soprattutto nei moduli a tutto schermo.
3. **Tastiera**: aprendo un modulo e scrivendo una nota, il pulsante «Salva» deve restare visibile sopra la tastiera.
4. **Chiamata**: toccare il telefono di un cliente apre il tastierino.
5. **Tocco lungo** su un orario dell'agenda: apre «Nuova chiusura».
6. **Modalità aereo**: dopo qualche secondo compare «Senza connessione». Salvando una nota e togliendo la modalità aereo, il salvataggio parte da solo.
7. **Android**: il tasto indietro chiude i moduli; niente contenuti sotto le barre di sistema.

## Domande ancora aperte

Sono quelle del PRD (capitolo 11). Per questa versione contano soprattutto: servizi, durate e prezzi; orari; indirizzo e telefono del negozio; se lavora da solo; a chi intestare gli account Apple e Google; nome e icona dell'app.
