This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Questo progetto: Milo Salon

L'agenda di un barbiere, con la prenotazione da parte dei clienti. Leggi `README.md` e `docs/` prima di cambiare qualcosa: `ARCHITECTURE.md` (com'è fatta), `DATABASE.md` (dati), `SECURITY.md` (permessi e limiti), `DECISIONI.md` (perché certe scelte).

- **Lingua**: nomi nel codice in inglese; testi dell'interfaccia, commenti, documentazione e messaggi di commit in italiano. Niente emoji nell'interfaccia.
- **Permessi**: ogni funzione pubblica in `convex/` si definisce con uno degli aiuti di `convex/lib/access.ts`: `staffQuery`/`staffMutation` per Milo, `customerQuery`/`customerMutation` per il cliente (che riceve solo la sua scheda, `ctx.client`), `accountMutation` per chi è collegato ma non ha ancora un profilo, `publicQuery` per chiunque: lì mai dati di persone. Va aggiunta all'elenco di `convex/access.test.ts`, altrimenti quel test fallisce. Le funzioni di servizio stanno in `convex/setup.ts` e sono `internal`.
- **Tempo**: istanti in millisecondi UTC; conversioni solo con `shared/time.ts`. Non usare `Intl` né `Date` in ora locale per orari e date del negozio.
- **Regole comuni**: ciò che serve sia all'app sia al server va in `shared/`, senza dipendenze da React Native o da Convex, con i suoi test.
- **Errori previsti**: il server li lancia con `appError(codice, messaggio in italiano)`; l'app li mostra con `describeError`.
- **Schermate**: intestazioni con `ScreenHeader` (o `ScreenTop` se l'intestazione è su misura), colori e misure da `src/theme`, icone da `src/components/icons.ts`. I moduli sono `fullScreenModal`; dentro un modulo le conferme si mostrano nella schermata, non con finestre sopra.
- **Azioni che pesano**: ciò che non si disfa con un tocco si conferma con `HoldButton`; dove si può tornare indietro, l'avviso porta «Annulla» (`feedback.toast` con `action`). Un salvataggio passa da `useBusy` e gli errori da `reportError`.
- **Movimento**: animazioni solo con i pezzi di `src/components/motion.tsx` e i tempi di `src/theme`, vibrazioni solo con `src/lib/haptics.ts`. Mentre i dati arrivano si mostra una sagoma (`Skeleton`, `CardListSkeleton`, `FormSkeleton`), non `Loading`.
- **Registro**: ogni mutation che cambia dati chiama `recordAudit` (`convex/lib/audit.ts`). In `details` mai nomi, telefoni o testi scritti a mano: il cliente si indica con `clientId`.
- **Sessione**: nell'app le letture passano da `useSessionQuery` o `useSessionPaginatedQuery`, mai da `useQuery`; quelle senza accesso da `usePublicQuery`. Restano in caldo cinque minuti (`src/lib/query-cache.ts`) e si buttano all'uscita. Ogni chiamata che chiude o cambia la sessione di questo dispositivo (uscita, password, verifica in due passaggi) passa da `signOut` o `changingSession` di `src/lib/auth-client.ts`.
- **Email**: si mandano solo da `convex/emails.ts`, dopo la transazione, e mai se il cliente sa già le stesse cose (`told`). Ciò che l'app raccoglie, manda o conserva è descritto in `shared/privacy.ts`: se cambia, cambiano quel testo e `PRIVACY_VERSION`.
- **Dati segnaposto**: servizi, prezzi e orari di partenza in `shared/defaults.ts` non sono quelli veri di Milo. Devono restare modificabili dalle Impostazioni.
- **Prima di dire finito**: `npm test`, `npm run typecheck`, `npm run lint`. Se hai toccato dipendenze o `metro.config.js`, anche `npx expo export --platform ios --platform android`: verifica che Hermes compili il pacchetto. Se hai cambiato una schermata e c'è un server Convex acceso, anche `npm run e2e` (README, «Prove nel browser»).
- **`metro.config.js`** esclude dai telefoni un modulo di `@convex-dev/better-auth` che serve solo al browser. Non toglierlo senza rifare la verifica qui sopra.
- Non creare pull request se non viene chiesto.

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
