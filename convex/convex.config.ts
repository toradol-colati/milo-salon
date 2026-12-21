import betterAuth from '@convex-dev/better-auth/convex.config';
import { defineApp } from 'convex/server';
import { v } from 'convex/values';

const app = defineApp({
  // Variabili d'ambiente del deployment. Si impostano con `npx convex env set`.
  env: {
    /** Chiave con cui Better Auth firma sessioni e token. Obbligatoria: senza, il deploy fallisce. */
    BETTER_AUTH_SECRET: v.string(),
    /** Indirizzo della versione web (es. https://agenda.example.it). Serve solo se la si usa. */
    SITE_URL: v.optional(v.string()),
    /** `true` solo sui deployment di sviluppo, per accedere da Expo Go. */
    ALLOW_EXPO_GO: v.optional(v.union(v.literal('true'), v.literal('false'))),
  },
});
app.use(betterAuth);

export default app;
