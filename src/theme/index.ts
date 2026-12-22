/**
 * Linguaggio visivo dell'app: carta color crema, inchiostro scuro, un solo
 * accento arancione. È lo stesso dei mockup mostrati a Milo.
 *
 * Le scelte fatte apposta (e il perché) sono in docs/DECISIONI.md, alla voce
 * «Linguaggio visivo». Colori, misure, caratteri e tempi delle animazioni si
 * prendono solo da qui: nelle schermate non si scrivono valori a mano.
 */
import { Fraunces_500Medium } from '@expo-google-fonts/fraunces/500Medium';
import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces/600SemiBold';
import { InstrumentSans_400Regular } from '@expo-google-fonts/instrument-sans/400Regular';
import { InstrumentSans_500Medium } from '@expo-google-fonts/instrument-sans/500Medium';
import { InstrumentSans_600SemiBold } from '@expo-google-fonts/instrument-sans/600SemiBold';
import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const colors = {
  background: '#faf3e1',
  /** Schede e campi: un bianco caldo, non il bianco puro. */
  surface: '#fffcf5',
  /** Il «cotone» della palette: orari di chiusura, righe premute, fondo dei selettori. */
  sunken: '#f5e7c6',
  /** Un periodo bloccato nell'agenda: un tono sotto `sunken`. */
  blocked: '#ebdbb1',
  border: '#e8dcbd',
  ink: '#222222',
  inkStrong: '#161616',
  /** Il nero dei pulsanti scuri mentre sono premuti. */
  inkPressed: '#333333',
  muted: '#6b6355',
  faint: '#a39b8a',
  /** Testo secondario sopra un fondo nero. */
  onInkMuted: '#d9d4c7',
  accent: '#ff6d1f',
  accentPressed: '#f05e10',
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

/** I file dei caratteri da caricare all'avvio (src/app/_layout.tsx). */
export const fontAssets = {
  Fraunces_500Medium,
  Fraunces_600SemiBold,
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
};

export const fonts = {
  /** Titoli: un carattere con le grazie, da insegna di bottega. */
  heading: 'Fraunces_600SemiBold',
  headingMedium: 'Fraunces_500Medium',
  /** Tutto il resto, numeri compresi. */
  body: 'InstrumentSans_400Regular',
  bodyMedium: 'InstrumentSans_500Medium',
  bodySemiBold: 'InstrumentSans_600SemiBold',
} as const satisfies Record<string, keyof typeof fontAssets>;

/**
 * Carattere a larghezza fissa del dispositivo, per ciò che si ricopia a mano
 * (chiavi e codici di riserva): distingue la I maiuscola dalla l minuscola.
 */
export const monoFont = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, Menlo, Consolas, monospace',
});

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/**
 * Gli angoli dicono a cosa serve un elemento: non c'è un raggio «di tutti».
 */
export const radius = {
  /** Riquadri dentro l'agenda: appuntamenti e blocchi. */
  block: 8,
  /** Ciò in cui si scrive o si sceglie: campi, scelte, righe di orario. */
  control: 12,
  /** Ciò che contiene: schede, avvisi, elenchi. */
  card: 18,
  /** Ciò che si apre sopra la schermata: finestre di conferma, calendario. */
  sheet: 26,
  /** Ciò che avvia un'azione: pulsanti, selettori, etichette. */
  pill: 999,
} as const;

/** Larghezza massima dei contenuti su schermi larghi (tablet, browser del computer). */
export const MAX_CONTENT_WIDTH = 640;

/** Altezza minima di tutto ciò che si tocca. */
export const TOUCH_TARGET = 44;

/** Le cifre occupano tutte la stessa larghezza: gli orari restano in colonna. */
const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

export const text = {
  title: { fontFamily: fonts.heading, fontSize: 30, lineHeight: 36, color: colors.inkStrong },
  heading: { fontFamily: fonts.heading, fontSize: 21, lineHeight: 27, color: colors.inkStrong },
  subheading: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.inkStrong,
  },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: colors.ink },
  bodyStrong: { fontFamily: fonts.bodySemiBold, fontSize: 16, lineHeight: 23, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted },
  smallStrong: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink,
  },
  caption: { fontFamily: fonts.bodyMedium, fontSize: 12, lineHeight: 16, color: colors.muted },
  /** Etichette di sezione in maiuscoletto. La spaziatura tra lettere si usa solo qui. */
  overline: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.muted,
  },
  /** Orari e numeri dentro il testo. */
  number: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.inkStrong,
    ...tabular,
  },
  /** Un orario in grande, come titolo di una scheda. */
  display: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.4,
    color: colors.inkStrong,
    ...tabular,
  },
} satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof text;

export const shadow: ViewStyle = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(22, 22, 22, 0.06), 0 6px 16px rgba(22, 22, 22, 0.07)' },
  default: {
    shadowColor: colors.inkStrong,
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
}) as ViewStyle;

/**
 * Tempi e molle delle animazioni. Il movimento qui serve a far capire cosa è
 * successo (ho premuto, è cambiato giorno, è stato salvato): è breve e non si
 * fa notare. Chi ha attivato «riduci movimento» sul telefono non lo vede.
 */
export const motion = {
  /** Un pulsante che si preme e torna: scatto rapido, quasi senza rimbalzo. */
  press: { stiffness: 520, damping: 30, mass: 0.6 },
  /** Un'evidenziazione che scivola da una voce all'altra. */
  glide: { stiffness: 380, damping: 32, mass: 0.8 },
  /** Dissolvenze di ciò che compare o scompare. */
  fade: 180,
  /** Il contenuto nuovo che entra di lato cambiando giorno. */
  slide: 220,
  /** Di quanto entra di lato, in punti. */
  slideDistance: 28,
  /** Quanto bisogna tenere premuto per confermare un'azione che non si annulla. */
  hold: 900,
  /** Un giro del luccichio sulle sagome di caricamento. */
  shimmer: 1100,
} as const;
