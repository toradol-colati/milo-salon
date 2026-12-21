/**
 * Linguaggio visivo dell'app: carta color crema, inchiostro scuro, un solo
 * accento arancione. È lo stesso dei mockup mostrati a Milo.
 */
import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const colors = {
  background: '#faf3e1',
  surface: '#ffffff',
  /** Crema più scura: orari di chiusura, righe premute. */
  sunken: '#f1e8d0',
  border: '#e6dcc3',
  ink: '#222222',
  inkStrong: '#161616',
  muted: '#6b6355',
  faint: '#a39b8a',
  accent: '#ff6d1f',
  /** Arancione leggibile come testo su fondo chiaro. */
  accentText: '#c24f0e',
  accentDark: '#9a3c08',
  accentTint: '#ffe3d3',
  green: '#2d5a4a',
  greenTint: '#dbe8e2',
  danger: '#b3261e',
  dangerTint: '#fbe3df',
  white: '#ffffff',
  overlay: 'rgba(22, 22, 22, 0.45)',
} as const;

export const fonts = {
  heading: 'SpaceGrotesk_700Bold',
  headingMedium: 'SpaceGrotesk_500Medium',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 14,
  pill: 999,
} as const;

/** Larghezza massima dei contenuti su schermi larghi (tablet, browser del computer). */
export const MAX_CONTENT_WIDTH = 640;

/** Altezza minima di tutto ciò che si tocca. */
export const TOUCH_TARGET = 44;

export const text = {
  title: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 34, color: colors.inkStrong },
  heading: { fontFamily: fonts.heading, fontSize: 20, lineHeight: 26, color: colors.inkStrong },
  subheading: {
    fontFamily: fonts.headingMedium,
    fontSize: 17,
    lineHeight: 22,
    color: colors.inkStrong,
  },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22, color: colors.ink },
  bodyStrong: { fontFamily: fonts.bodySemiBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted },
  smallStrong: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink,
  },
  caption: { fontFamily: fonts.bodyMedium, fontSize: 12, lineHeight: 16, color: colors.muted },
  /** Etichette di sezione in maiuscoletto. */
  overline: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.muted,
  },
  /** Orari e numeri: Space Grotesk ha cifre larghe e leggibili. */
  number: { fontFamily: fonts.headingMedium, fontSize: 16, lineHeight: 22, color: colors.inkStrong },
} satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof text;

export const shadow: ViewStyle = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(22, 22, 22, 0.06), 0 4px 12px rgba(22, 22, 22, 0.05)' },
  default: {
    shadowColor: '#161616',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
}) as ViewStyle;
