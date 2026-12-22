# Sicurezza e privacy

Cosa protegge i dati in questa versione, cosa è stato verificato, cosa manca. Vale per la v0, usata solo da Milo: aprire l'app ai clienti cambia il quadro e richiede una revisione nuova.

## Cosa c'è da proteggere

- La **rubrica**: nomi, telefoni, eventuali email e note sui clienti.
- L'**agenda**: chi viene, quando, per cosa.
- L'**account di Milo**, che dà accesso a tutto.

Non ci sono pagamenti né dati sensibili in senso stretto. Il danno realistico è la rubrica che finisce in mani sbagliate, o l'agenda manomessa.

## Chi può fare cosa

- **Ogni funzione del server controlla chi chiama.** Query e mutation sono definite con `staffQuery` e `staffMutation` (`convex/lib/access.ts`): senza una sessione valida rispondono `UNAUTHENTICATED`, con una sessione di un utente che non è nella tabella `staff` rispondono `FORBIDDEN`. L'app non decide mai da sola.
- L'unica eccezione è `me:get`, che dice a chi è collegato il proprio nome e se è abilitato. Non rivela altro.
- Le funzioni di servizio (`convex/setup.ts`: creare un account, cambiare una password, dati di esempio) sono `internal`: non si possono chiamare dall'app né da internet, solo da terminale con le credenziali del progetto Convex.
- **Dall'app non ci si registra.** La creazione di account è spenta in Better Auth; l'unico modo è `setup:createAdmin`.

Un test (`convex/access.test.ts`) prova ogni funzione pubblica da non collegato e da utente non abilitato, e fallisce se si aggiunge una funzione senza metterla nell'elenco.

## Accesso

| Aspetto | Scelta |
| --- | --- |
| Metodo | Email e password (Better Auth dentro Convex) |
| Password | Almeno 10 caratteri. Nel database c'è solo l'hash, mai la password |
| Durata della sessione | 90 giorni, rinnovata a ogni uso. Milo usa il suo telefono e non deve rientrare ogni giorno |
| Dove sta la sessione | iPhone e Android: portachiavi del sistema. Browser: `localStorage` |
| Tentativi | 3 accessi ogni 10 secondi, poi il server risponde «troppi tentativi» |
| Uscita | Cancella la sessione dal dispositivo **e** dal server |
| Password dimenticata o telefono perso | `npx convex run setup:setPassword …` cambia la password e chiude tutte le sessioni |

Il server accetta richieste di accesso solo da origini note: l'app installata (`milosalon://`) e l'indirizzo della versione web scritto in `SITE_URL`, senza caratteri jolly. Gli indirizzi di Expo Go (`exp://…`) sono accettati solo se sul server è impostata `ALLOW_EXPO_GO=true`: **va fatto solo in sviluppo, mai in produzione**.

## Dati in ingresso

Il server non si fida dell'app. Ogni funzione dichiara il tipo dei suoi argomenti (Convex li rifiuta se non corrispondono) e poi controlla i valori: lunghezze dei testi, intervalli dei numeri, orari a minuto intero e in un arco di anni sensato, telefoni in formato valido. Gli identificativi dei documenti sono generati da Convex e non sono prevedibili.

L'app non costruisce HTML a mano e non esegue testo come codice: nomi e note scritti da Milo vengono sempre mostrati come testo.

## Segreti

- `BETTER_AUTH_SECRET` sta solo nelle variabili d'ambiente di Convex. Deve essere diversa tra sviluppo e produzione.
- `.env.local` non viene caricato su GitHub (è in `.gitignore`). Contiene solo l'indirizzo del server.
- Le variabili `EXPO_PUBLIC_*` finiscono dentro l'app e sono quindi pubbliche: ci stanno solo indirizzi, mai chiavi.
- Nel repository non ci sono password né chiavi.

## Privacy (GDPR)

Fatto:

- **Dati minimi**: di un cliente servono solo il nome; telefono, email e note sono facoltativi.
- **Cancellazione**: eliminare un cliente dalla scheda cancella anche tutto il suo storico.
- Nessuno strumento di tracciamento o statistica di terze parti nell'app.

Da fare prima di metterci i dati veri dei clienti:

- **Regione europea.** Convex può ospitare i dati in Irlanda (`aws-eu-west-1`). La regione si sceglie alla creazione e **non si può cambiare dopo**: conviene impostarla come predefinita nelle impostazioni del team Convex prima di creare il progetto di produzione.
- Accordo sul trattamento dei dati (DPA) con Convex.
- Informativa privacy per i clienti e decisione su quanto conservare lo storico.

## Limiti noti

**Sul web la sessione sta in `localStorage`.** Il PRD chiedeva un cookie `httpOnly`. App web e Convex stanno su domini diversi e i browser bloccano i cookie tra domini; il metodo previsto da Convex + Better Auth salva la sessione nel browser. Il rischio è che uno script estraneo eseguito nella pagina possa leggerla. Oggi l'app non carica script di terze parti e non inserisce mai testo come HTML, quindi il rischio è basso; va però rivisto prima di aprire la versione web ai clienti (per esempio servendo app e accesso dallo stesso dominio). Su iPhone e Android il problema non esiste.

**Il limite sui tentativi di accesso va verificato in produzione.** Better Auth riconosce chi chiama dall'intestazione `x-forwarded-for`. Nelle prove locali non c'è, e i 3 tentativi ogni 10 secondi valgono in totale invece che per singolo visitatore: per indovinare una password è un freno forte, ma qualcuno che bombardasse la pagina di accesso potrebbe impedire a Milo di entrare finché dura (chi è già dentro non ne risente). Sul server vero bisogna controllare se Convex passa quell'intestazione e se ci si può fidare del suo contenuto, e regolare di conseguenza `advanced.ipAddress` in `convex/auth.ts`.

**Nessun secondo fattore e nessun recupero password via email.** Accettabile con un solo utente che ha chi gli gestisce l'app; da aggiungere con la v1.

**Nessun registro delle modifiche.** Non si tiene traccia di chi ha cambiato cosa. Con un solo utente non serve.

**Segnalazioni di `npm audit`.** Al momento ne riporta alcune su `plist`, `minimatch` e `css-what`. Sono strumenti che Expo usa per compilare, o parti di librerie che l'app non include: nessuna gira dentro l'app (verificato sui pacchetti compilati). Si chiudono aggiornando l'SDK di Expo; le correzioni proposte da `npm audit fix` vanno ignorate, perché riporterebbero Expo a una versione vecchia.

## Verifiche fatte

- Test automatici sui permessi di tutte le funzioni pubbliche.
- Accesso provato da ogni origine: accettato da web, app installata ed Expo Go (solo con la variabile di sviluppo), rifiutato da un'origine sconosciuta.
- Dopo l'uscita, la vecchia sessione rimessa a mano nel browser viene rifiutata dal server.
- Aprendo un indirizzo interno senza essere collegati compare la schermata di accesso.
- Password sbagliata e troppi tentativi danno messaggi chiari, senza rivelare se l'email esiste.

## Prima del lancio

1. `/security-review` sull'intero progetto.
2. Server di produzione separato da quello di sviluppo, in regione europea, con una `BETTER_AUTH_SECRET` nuova e **senza** `ALLOW_EXPO_GO`.
3. `SITE_URL` con l'indirizzo definitivo della versione web, in `https`.
4. Password di Milo lunga e non usata altrove.
5. Backup deciso e provato ([DATABASE.md](DATABASE.md#backup)).
6. Informativa privacy e accordo con Convex.
7. Prova su un telefono vero delle voci in [DECISIONI.md](DECISIONI.md#da-verificare-sul-telefono).
