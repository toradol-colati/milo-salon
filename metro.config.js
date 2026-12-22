// Configurazione di Metro, il programma che impacchetta il codice dell'app.
// https://docs.expo.dev/versions/latest/config/metro/
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

/**
 * Il plugin "cross-domain" di @convex-dev/better-auth serve solo nel browser
 * (vedi src/lib/auth-client.ts), ma sta nello stesso file da cui si importa
 * anche `convexClient`, quindi finirebbe pure nell'app per iPhone e Android.
 * Si porta dietro codice pensato per il server (better-auth/cookies) che
 * contiene un `import()` dinamico: Hermes, il motore JavaScript di React
 * Native, non lo accetta e la compilazione dell'app si ferma con
 * "Invalid expression encountered".
 *
 * Su iPhone e Android quel modulo viene quindi sostituito da uno vuoto.
 * Se dopo un aggiornamento dei pacchetti `npx expo export --platform ios`
 * torna a dare quell'errore, il file ha cambiato posto: va aggiornato qui.
 */
const WEB_ONLY_MODULE = /@convex-dev[\\/]better-auth[\\/]dist[\\/]plugins[\\/]cross-domain[\\/]client\.js$/;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolution = context.resolveRequest(context, moduleName, platform);
  if (
    platform !== 'web' &&
    resolution.type === 'sourceFile' &&
    WEB_ONLY_MODULE.test(resolution.filePath)
  ) {
    return { type: 'empty' };
  }
  return resolution;
};

module.exports = config;
