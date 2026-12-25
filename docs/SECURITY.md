# Sicurezza e privacy

Cosa protegge i dati, cosa è stato verificato, cosa manca. Vale per Milo e per i clienti che prenotano.

## Cosa c'è da proteggere

- La **rubrica**: nomi, telefoni, eventuali email e note sui clienti.
- L'**agenda**: chi viene, quando, per cosa.
- L'**account di Milo**, che dà accesso a tutto.
- Gli **account dei clienti**: ognuno vede solo sé stesso.

Non ci sono pagamenti. Non sono previsti dati sensibili, ma le note sono testo libero: l'app avvisa Milo di non scriverci di salute. Il danno realistico è la rubrica che finisce in mani sbagliate, o l'agenda manomessa.

## Chi può fare cosa

- **Ogni funzione del server controlla chi chiama.** Quelle di Milo sono definite con `staffQuery` e `staffMutation` (`convex/lib/access.ts`): senza una sessione valida rispondono `UNAUTHENTICATED`, a chi non è nella tabella `staff` rispondono `FORBIDDEN`. L'app non decide mai da sola.
- **Un cliente riceve solo la sua scheda.** `customerQuery` e `customerMutation` la cercano dalla sessione e la danno già pronta alla funzione: l'app non manda mai un identificativo di cliente, quindi non può mandarne uno altrui. L'appuntamento di un altro risulta inesistente. Note, assenze e motivi delle chiusure non gli arrivano, salvo nella copia dei suoi dati che chiede lui.
- **Chiunque può leggere due cose**: i dati del negozio e gli orari liberi (`booking:shop`, `booking:slots`). Dagli orari liberi si capisce quando Milo è occupato, non con chi.
- `me:get` dice a chi è collegato nome, email e ruolo suoi. Non rivela altro.
- Le funzioni di servizio (`convex/setup.ts`: creare un account, cambiare una password, spegnere la verifica in due passaggi, dati di esempio) sono `internal`: non si possono chiamare dall'app né da internet, solo da terminale con le credenziali del progetto Convex.
- **Dall'app si registrano solo i clienti**, e solo a prenotazioni aperte. Nessuna registrazione porta nella tabella `staff`: quella si scrive solo con `setup:createAdmin`.

Un test (`convex/access.test.ts`) prova ogni funzione pubblica da non collegato e da utente non abilitato, e fallisce se si aggiunge una funzione senza metterla nell'elenco.

## Accesso

| Aspetto | Scelta |
| --- | --- |
| Metodo | Email e password (Better Auth dentro Convex) |
| Password | Almeno 10 caratteri, rifiutata se compare negli elenchi di password rubate. Nel database c'è solo l'hash, mai la password |
| Secondo passaggio | Facoltativo, si attiva dalle Impostazioni: codice di 6 cifre di un'app di autenticazione, più 10 codici di riserva che valgono una volta sola |
| Tentativi | Dopo 5 password sbagliate l'accesso con quell'email è sospeso per 15 minuti. Contano anche quelle scritte da chi è già collegato (cambio password o email, verifica in due passaggi, cancellazione). Lo stesso dopo 5 codici sbagliati al secondo passaggio |
| Durata della sessione | 90 giorni, rinnovata a ogni uso. Milo usa il suo telefono e non deve rientrare ogni giorno |
| Dove sta la sessione | iPhone e Android: portachiavi del sistema. Browser: `localStorage` |
| Uscita | Cancella la sessione dal dispositivo **e** dal server. Dalle Impostazioni si scollegano anche tutti gli altri dispositivi. In entrambi i casi l'accesso finisce subito |
| Cambio password | Dall'app, scrivendo quella di adesso. Di norma scollega gli altri dispositivi |
| Password dimenticata | Codice di 6 cifre per email, valido 10 minuti; la password nuova chiude tutte le sessioni e un'email lo dice. La risposta è la stessa se l'indirizzo non esiste. Da terminale resta `npx convex run setup:setPassword …` |
| Registrazione | L'email va confermata con un codice, altrimenti non si entra |
| Cambio email | Password di adesso più un codice sull'indirizzo nuovo; il vecchio viene avvisato |
| Telefono con i codici perso | Un codice di riserva. Se mancano anche quelli, `npx convex run setup:resetTwoFactor …` |

Il server accetta richieste di accesso solo da origini note: l'app installata (`milosalon://`) e l'indirizzo della versione web scritto in `SITE_URL`, senza caratteri jolly. Gli indirizzi di Expo Go (`exp://…`) sono accettati solo se sul server è impostata `ALLOW_EXPO_GO=true`: **va fatto solo in sviluppo, mai in produzione**.

**Sospensione per account** (`convex/signInGuard.ts`). Il freno di Better Auth conta i tentativi per indirizzo IP, e l'indirizzo lo legge dall'intestazione `x-forwarded-for`. Sul server di prova quell'intestazione si può inventare: cambiandola a ogni richiesta il freno non scatta mai. Per questo i tentativi si contano anche per email, qualunque sia l'indirizzo di chi chiama: 5 errori in 15 minuti sospendono l'accesso con quell'email per 15 minuti, anche a chi scrive la password giusta. Dell'email si salva solo l'impronta. Chi è già dentro non se ne accorge. La sospensione viene scritta nel registro.

Il rovescio: chi conosce l'email di Milo può tenergli sospeso l'accesso sbagliando apposta. Non entra, ma gli impedisce di rientrare da un dispositivo nuovo finché insiste. Il telefono già collegato continua a funzionare, e `setup:setPassword` toglie la sospensione.

**Sessione controllata a ogni richiesta** (`convex/lib/access.ts`). Convex riconosce chi chiama da un gettone che vale un quarto d'ora, e che resterebbe buono anche dopo la chiusura della sessione. Per questo ogni funzione controlla che la sessione scritta nel gettone esista ancora: uscire, scollegare gli altri dispositivi o reimpostare la password toglie l'accesso in quel momento, non un quarto d'ora dopo. Il dispositivo scollegato se ne accorge da solo, torna alla schermata di accesso e dice perché.

**Codici per email.** Al massimo 5 all'ora per indirizzo e 60 in tutto, e 40 registrazioni all'ora: oltre, qualcuno starebbe usando l'app per riempire caselle altrui o per consumare le email del mese. Un cliente può fare 10 prenotazioni e 20 modifiche al profilo al giorno.

**Il numero di telefono non è verificato.** Per questo chi si registra non eredita la scheda che ha già quel numero: la unisce Milo, quando è sicuro. Unire per sbaglio mostrerebbe a qualcuno lo storico di un altro. Per lo stesso motivo, se Milo prende un appuntamento scrivendo un numero che è di un cliente con un account, l'app gli chiede se è la stessa persona anche quando il nome coincide: chi si fosse registrato con nome e numero di un altro ne vedrebbe gli appuntamenti. In rubrica si legge chi ha un account.

**Chi prenota solo chiamando non riparte da zero.** Se un cliente bloccato, o con troppe assenze, cancella l'account, per 180 giorni restano l'impronta della sua email, il blocco e il numero di assenze (tabella `restrictions`): registrandosi di nuovo con la stessa email li ritrova. Di tutti gli altri non resta nulla. Con un'email diversa si aggira: è un freno, non un muro.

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

Il codice dà gli strumenti; se l'uso rispetta la legge dipende anche da scelte e documenti che spettano a chi risponde dei dati (il titolare, Milo). **Questa pagina non certifica nulla.**

| Tema | Cosa fa l'app | Cosa resta al titolare |
| --- | --- | --- |
| Informativa | La compone dai dati nelle Impostazioni (`shared/privacy.ts`), la mostra prima della registrazione, salva quando e quale versione è stata letta | Farla controllare e approvarla: basi giuridiche, fornitori, tempi |
| Dati minimi | Nome, telefono, email. Niente statistiche né tracciamento di terzi | Usare le note solo per ciò che serve al taglio |
| Conservazione | Passato il tempo scelto senza appuntamenti, la scheda va nel cestino e dopo 30 giorni sparisce, account compreso | **Scegliere quanto**: nessun valore è già impostato, e senza non si apre ai clienti |
| Accesso e copia | «Scarica i tuoi dati» dal profilo; «Esporta i dati» dalla scheda, per chi lo chiede a voce | Rispondere entro un mese a chi scrive |
| Correzione | Il cliente cambia da solo nome, telefono, email, password | |
| Cancellazione | «Cancella il mio account» toglie subito scheda, appuntamenti e accesso. Nel registro non resta il nome. Di chi poteva prenotare solo chiamando resta l'impronta dell'email per 180 giorni | **Confermare i 180 giorni** (`RESTRICTION_KEEP_DAYS` in `shared/defaults.ts`; l'informativa si aggiorna da sola) e la base giuridica. Verificare se obblighi fiscali chiedono di tenere altro, fuori dall'app |
| Promemoria | Si spengono dal profilo. Nessuna email pubblicitaria | Non usare gli indirizzi per promozioni senza un consenso a parte |
| Minori | Chi si registra dichiara di avere almeno 14 anni | |
| Fornitori | Convex (dati) e Resend (email), società statunitensi | Accettare i loro accordi sul trattamento (DPA), tenere un registro dei trattamenti |
| Violazioni | Registro delle attività, sospensione degli accessi, scollegamento immediato | Sapere chi avvisare: il Garante entro 72 ore, quando serve |

**Regione europea.** Convex può ospitare i dati in Irlanda (`aws-eu-west-1`). La regione si sceglie alla creazione e **non si può cambiare dopo**: conviene impostarla come predefinita nelle impostazioni del team Convex prima di creare il progetto di produzione.

## Limiti noti

**Sul web la sessione sta in `localStorage`.** Il PRD chiedeva un cookie `httpOnly`. App web e Convex stanno su domini diversi e i browser bloccano i cookie tra domini; il metodo previsto da Convex + Better Auth salva la sessione nel browser. Il rischio è che uno script estraneo eseguito nella pagina possa leggerla. Oggi l'app non carica script di terze parti e non inserisce mai testo come HTML, quindi il rischio è basso. Vale anche per i clienti che usano il browser; per toglierlo servono app e accesso sullo stesso dominio. Su iPhone e Android il problema non esiste.

**Il freno per indirizzo IP va verificato in produzione.** Contro chi prova le password c'è la sospensione per account, che non dipende dall'indirizzo. Resta da capire se sul server vero Convex passa `x-forwarded-for` e se ci si può fidare: dopo un accesso dall'app vera si guardano le chiavi della tabella `rateLimit` nella dashboard di Convex. Se cominciano con un indirizzo IP il freno vale per visitatore; se cominciano con `no-trusted-ip` vale in totale, e qualcuno che bombardasse la pagina di accesso potrebbe rallentare anche Milo e i clienti. Per lo stesso motivo le letture della sessione sono escluse dal conteggio: con i valori di serie, cento aperture dell'app in dieci secondi avrebbero lasciato fuori tutti (visto sul server di prova il 25 dicembre 2026, e corretto).

**La verifica in due passaggi non è obbligatoria.** Va attivata sull'account di Milo prima di metterci i dati veri.

**Segnalazioni di `npm audit`.** Al momento ne riporta alcune su `plist`, `minimatch`, `css-what` e `domutils`, nessuna critica. Sono strumenti che Expo usa per compilare, o parti di librerie che l'app non include: nessuna gira dentro l'app (verificato sui pacchetti compilati). Si chiudono aggiornando l'SDK di Expo; le correzioni proposte da `npm audit fix` vanno ignorate, perché riporterebbero Expo a una versione vecchia. I controlli automatici su GitHub si fermano solo per le falle critiche e stampano il resto.

## Verifiche fatte

- Test automatici sui permessi di tutte le funzioni pubbliche.
- Accesso provato da ogni origine: accettato da web, app installata ed Expo Go (solo con la variabile di sviluppo), rifiutato da un'origine sconosciuta.
- Dopo l'uscita, la vecchia sessione rimessa a mano nel browser viene rifiutata dal server.
- Aprendo un indirizzo interno senza essere collegati compare la schermata di accesso.
- Sospensione per account, sul server di prova: 8 password sbagliate, ognuna con un `x-forwarded-for` diverso, danno 5 rifiuti e poi la sospensione, che vale anche per la password giusta.
- Verifica in due passaggi, sul server di prova: attivazione, accesso con codice e con codice di riserva, codice di riserva non riusabile, disattivazione; 5 codici sbagliati sospendono anche il codice giusto.
- Password nuova troppo corta, uguale all'esempio del README o con quella di adesso sbagliata: rifiutata con un messaggio chiaro.
- Dispositivo scollegato, sul server di prova: con il gettone che aveva già in mano non legge più nulla, e lo stesso vale dopo l'uscita. Prima di questo controllo continuava a leggere. Nel browser, sempre sul server di prova, torna alla schermata di accesso in circa un secondo senza che nessuno lo tocchi.
- Cliente, sul server di prova: registrazione rifiutata a prenotazioni chiuse; accesso rifiutato senza email confermata; codice sbagliato rifiutato; indirizzi delle schermate di Milo aperti a mano, che riportano ai propri appuntamenti; account cancellato, che non entra più.
- 150 letture della chiave pubblica in pochi istanti: tutte accettate.
- `/security-review` del 25 dicembre 2026 su questo ramo: tre difetti trovati (appuntamenti presi per chi si era registrato con nome e numero di un altro, password provate senza limite da un dispositivo collegato, blocco che spariva rifacendo l'account), corretti e coperti da test.
- Gli stessi percorsi dall'app, nel browser: `npm run e2e`.

## Prima del lancio

1. Rendere **privato** il repository su GitHub (oggi è pubblico): Settings, General, Danger Zone.
2. `/security-review` di nuovo, se dopo quella del 25 dicembre 2026 cambiano accesso, permessi o dati.
3. Server di produzione separato da quello di sviluppo, in regione europea, con una `BETTER_AUTH_SECRET` nuova e **senza** `ALLOW_EXPO_GO`.
4. `SITE_URL` con l'indirizzo definitivo della versione web, in `https`.
5. Password di Milo lunga e non usata altrove, e verifica in due passaggi attiva sul suo account.
6. Controllo del freno per indirizzo IP sul server vero (vedi «Limiti noti»).
7. Backup deciso e provato ([DATABASE.md](DATABASE.md#backup)).
8. Le voci della colonna «Cosa resta al titolare» in «Privacy», accordi con Convex e Resend compresi.
9. Dominio delle email verificato su Resend, e una prova vera: registrazione, codice, conferma, promemoria. **Senza** `EMAIL_API_URL` in produzione.
10. Prova su un telefono vero delle voci in [DECISIONI.md](DECISIONI.md#da-verificare-sul-telefono).
