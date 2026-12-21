/**
 * Indirizzi del backend Convex. `npx convex dev` scrive EXPO_PUBLIC_CONVEX_URL
 * in `.env.local`; l'indirizzo delle rotte HTTP (accesso) è lo stesso con
 * `.site` al posto di `.cloud`, e si può indicare a mano se è diverso.
 */
export const convexUrl: string | undefined = process.env.EXPO_PUBLIC_CONVEX_URL || undefined;

function deriveSiteUrl(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  return url.endsWith('.convex.cloud') ? url.replace(/\.convex\.cloud$/, '.convex.site') : undefined;
}

export const convexSiteUrl: string | undefined =
  process.env.EXPO_PUBLIC_CONVEX_SITE_URL || deriveSiteUrl(convexUrl);

export const isConfigured = convexUrl !== undefined && convexSiteUrl !== undefined;
