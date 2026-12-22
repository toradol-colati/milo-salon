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
- Le funzioni di servizio (`convex/setup.ts`: creare un account, cambiare una password, spegnere la verifica in due passaggi, dati di esempio) sono `internal`: non si possono chiamare dall'app né da internet, solo da terminale con le credenziali del progetto Convex.
- **Dall'app non ci si registra.** La creazione di account è spenta in Better Auth; l'unico modo è `setup:createAdmin`.

Un test (`convex/access.test.ts`) prova ogni funzione pubblica da non collegato e da utente non abilitato, e fallisce se si aggiunge una funzione senza metterla nell'elenco.

## Accesso

| Aspetto | Scelta |
| --- | --- |
| Metodo | Email e password (Better Auth dentro Convex) |
| Password | Almeno 10 caratteri, rifiutata se compare negli elenchi di password rubate. Nel database c'è solo l'hash, mai la password |
| Secondo passaggio | Facoltativo, si attiva dalle Impostazioni: codice di 6 cifre di un'app di autenticazione, più 10 codici di riserva che valgono una volta sola |
| Tentativi | Dopo 5 password sbagliate l'accesso con quell'email è sospeso per 15 minuti. Lo stesso dopo 5 codici sbagliati al secondo passaggio |
| Durata della sessione | 90 giorni, rinnovata a ogni uso. Milo usa il suo telefono e non deve rientrare ogni giorno |
| Dove sta la sessione | iPhone e Android: portachiavi del sistema. Browser: `localStorage` |
| Uscita | Cancella la sessione dal dispositivo **e** dal server. Dalle Impostazioni si scollegano anche tutti gli altri dispositivi. In entrambi i casi l'accesso finisce subito |
| Cambio password | Dall'app, scrivendo quella di adesso. Di norma scollega gli altri dispositivi |
| Password dimenticata | `npx convex run setup:setPassword …`: cambia la password, chiude tutte le sessioni, toglie la sospensione |
| Telefono con i codici perso | Un codice di riserva. Se mancano anche quelli, `npx convex run setup:resetTwoFactor …` |

Il server accetta richieste di accesso solo da origini note: l'app installata (`milosalon://`) e l'indirizzo della versione web scritto in `SITE_URL`, senza caratteri jolly. Gli indirizzi di Expo Go (`exp://…`) sono accettati solo se sul server è impostata `ALLOW_EXPO_GO=true`: **va fatto solo in sviluppo, mai in produzione**.

**Sospensione per account** (`convex/signInGuard.ts`). Il freno di Better Auth conta i tentativi per indirizzo IP, e l'indirizzo lo legge dall'intestazione `x-forwarded-for`. Sul server di prova quell'intestazione si può inventare: cambiandola a ogni richiesta il freno non scatta mai. Per questo i tentativi si contano anche per email, qualunque sia l'indirizzo di chi chiama: 5 errori in 15 minuti sospendono l'accesso con quell'email per 15 minuti, anche a chi scrive la password giusta. Dell'email si salva solo l'impronta. Chi è già dentro non se ne accorge. La sospensione viene scritta nel registro.

Il rovescio: chi conosce l'email di Milo può tenergli sospeso l'accesso sbagliando apposta. Non entra, ma gli impedisce di rientrare da un dispositivo nuovo finché insiste. Il telefono già collegato continua a funzionare, e `setup:setPassword` toglie la sospensione.

**Sessione controllata a ogni richiesta** (`convex/lib/access.ts`). Convex riconosce chi chiama da un gettone che vale un quarto d'ora, e che resterebbe buono anche dopo la chiusura della sessione. Per questo ogni funzione controlla che la sessione scritta nel gettone esista ancora: uscire, scollegare gli altri dispositivi o reimpostare la password toglie l'accesso in quel momento, non un quarto d'ora dopo. Il dispositivo scollegato se ne accorge da solo, torna alla schermata di accesso e dice perché.

**Password rubate** (`convex/lib/passwords.ts`). A ogni password nuova il server chiede a Have I Been Pwned se compare in un elenco di password trafugate. Partono solo i primi 5 caratteri della sua impronta, mai la password. Se il servizio non risponde entro 4 secondi la password passa: un guasto altrui non deve bloccare Milo.

**Verifica in due passaggi.** La chiave e i codici di riserva sono salvati cifrati con `BETTER_AUTH_SECRET`. Cambiare quella variabile li rende illeggibili: prima va spenta la verifica, oppure dopo si usa `setup:resetTwoFactor`. I codici di riserva si vedono una volta sola, quando vengono creati.

## Registro delle attività

Ogni accesso, ogni modifica (appuntamenti, clienti, chiusure, servizi, impostazioni, password, verifica in due passaggi) e ogni esportazione lascia una riga con chi, cosa e quando: `convex/lib/audit.ts`, visibile da Impostazioni. La riga viene scritta nella stessa transazione della modifica, quindi non esiste l'una senza l'altra.

Nel registro non ci sono nomi, telefoni né note: il cliente è indicato con il suo identificativo e il nome si legge dalla scheda al momento di mostrarlo. Cancellata la scheda, la riga resta ma dice «un cliente eliminato». Le righe si cancellano da sole dopo 365 giorni.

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
- **Cancellazione**: una scheda eliminata passa nel cestino con i suoi appuntamenti e dopo 30 giorni sparisce per sempre, da sola. «Cancella per sempre» nel cestino lo fa subito. Nel registro non resta il nome.
- **Accesso e portabilità**: dalla scheda, «Esporta i dati» produce un file con tutto ciò che l'app conserva su quel cliente.
- Nessuno strumento di tracciamento o statistica di terze parti nell'app.

Da fare prima di metterci i dati veri dei clienti:

- **Regione europea.** Convex può ospitare i dati in Irlanda (`aws-eu-west-1`). La regione si sceglie alla creazione e **non si può cambiare dopo**: conviene impostarla come predefinita nelle impostazioni del team Convex prima di creare il progetto di produzione.
- Accordo sul trattamento dei dati (DPA) con Convex.
- Informativa privacy per i clienti e decisione su quanto conservare lo storico.

## Limiti noti

**Sul web la sessione sta in `localStorage`.** Il PRD chiedeva un cookie `httpOnly`. App web e Convex stanno su domini diversi e i browser bloccano i cookie tra domini; il metodo previsto da Convex + Better Auth salva la sessione nel browser. Il rischio è che uno script estraneo eseguito nella pagina possa leggerla. Oggi l'app non carica script di terze parti e non inserisce mai testo come HTML, quindi il rischio è basso; va però rivisto prima di aprire la versione web ai clienti (per esempio servendo app e accesso dallo stesso dominio). Su iPhone e Android il problema non esiste.

**Il freno per indirizzo IP va verificato in produzione.** Contro chi prova le password c'è la sospensione per account, che non dipende dall'indirizzo. Resta da capire se sul server vero Convex passa `x-forwarded-for` e se ci si può fidare: dopo un accesso dall'app vera si guardano le chiavi della tabella `rateLimit` nella dashboard di Convex. Se cominciano con un indirizzo IP il freno vale per visitatore; se cominciano con `no-trusted-ip` vale in totale, e qualcuno che bombardasse la pagina di accesso potrebbe rallentare anche Milo.

**Nessun recupero della password via email.** L'app non manda email. Chi dimentica la password passa da chi gestisce l'app (`setup:setPassword`). Da aggiungere con la v1.

**La verifica in due passaggi non è obbligatoria.** Va attivata sull'account di Milo prima di metterci i dati veri.

**Segnalazioni di `npm audit`.** Al momento ne riporta alcune su `plist`, `minimatch` e `css-what`, nessuna critica. Sono strumenti che Expo usa per compilare, o parti di librerie che l'app non include: nessuna gira dentro l'app (verificato sui pacchetti compilati). Si chiudono aggiornando l'SDK di Expo; le correzioni proposte da `npm audit fix` vanno ignorate, perché riporterebbero Expo a una versione vecchia. I controlli automatici su GitHub si fermano solo per le falle critiche e stampano il resto.

## Verifiche fatte

- Test automatici sui permessi di tutte le funzioni pubbliche.
- Accesso provato da ogni origine: accettato da web, app installata ed Expo Go (solo con la variabile di sviluppo), rifiutato da un'origine sconosciuta.
- Dopo l'uscita, la vecchia sessione rimessa a mano nel browser viene rifiutata dal server.
- Aprendo un indirizzo interno senza essere collegati compare la schermata di accesso.
- Sospensione per account, sul server di prova: 8 password sbagliate, ognuna con un `x-forwarded-for` diverso, danno 5 rifiuti e poi la sospensione, che vale anche per la password giusta.
- Verifica in due passaggi, sul server di prova: attivazione, accesso con codice e con codice di riserva, codice di riserva non riusabile, disattivazione; 5 codici sbagliati sospendono anche il codice giusto.
- Password nuova troppo corta, uguale all'esempio del README o con quella di adesso sbagliata: rifiutata con un messaggio chiaro.
- Dispositivo scollegato, sul server di prova: con il gettone che aveva già in mano non legge più nulla, e lo stesso vale dopo l'uscita. Prima di questo controllo continuava a leggere. Nel browser, sempre sul server di prova, torna alla schermata di accesso in circa un secondo senza che nessuno lo tocchi.
- Gli stessi percorsi dall'app, nel browser: `npm run e2e`.

## Prima del lancio

1. Rendere **privato** il repository su GitHub (oggi è pubblico): Settings, General, Danger Zone.
2. `/security-review` sull'intero progetto.
3. Server di produzione separato da quello di sviluppo, in regione europea, con una `BETTER_AUTH_SECRET` nuova e **senza** `ALLOW_EXPO_GO`.
4. `SITE_URL` con l'indirizzo definitivo della versione web, in `https`.
5. Password di Milo lunga e non usata altrove, e verifica in due passaggi attiva sul suo account.
6. Controllo del freno per indirizzo IP sul server vero (vedi «Limiti noti»).
7. Backup deciso e provato ([DATABASE.md](DATABASE.md#backup)).
8. Informativa privacy e accordo con Convex.
9. Prova su un telefono vero delle voci in [DECISIONI.md](DECISIONI.md#da-verificare-sul-telefono).
