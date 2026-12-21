import { Text, type TextProps } from 'react-native';

import { text, type TextVariant } from '@/theme';

type Props = TextProps & {
  variant?: TextVariant;
  color?: string;
};

/** Tutto il testo dell'app passa da qui, così caratteri e misure restano coerenti. */
export function AppText({ variant = 'body', color, style, ...rest }: Props) {
  return <Text {...rest} style={[text[variant], color ? { color } : null, style]} />;
}
