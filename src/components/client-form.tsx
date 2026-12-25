import { TextField } from './fields';

export type ClientDraft = { name: string; phone: string; email: string; notes: string };

export const EMPTY_CLIENT: ClientDraft = { name: '', phone: '', email: '', notes: '' };

/** I campi della scheda cliente, usati sia per crearla sia per modificarla. */
export function ClientForm({
  value,
  hasAccount = false,
  onChange,
}: {
  value: ClientDraft;
  /** Con un account l'email è quella con cui entra: la cambia solo lui. */
  hasAccount?: boolean;
  onChange: (draft: ClientDraft) => void;
}) {
  return (
    <>
      <TextField
        label="Nome e cognome"
        value={value.name}
        onChangeText={(name) => onChange({ ...value, name })}
        autoCapitalize="words"
        autoComplete="off"
        maxLength={60}
        testID="client-name"
      />
      <TextField
        label="Telefono"
        hint="Facoltativo. Senza prefisso si intende un numero italiano."
        value={value.phone}
        onChangeText={(phone) => onChange({ ...value, phone })}
        inputMode="tel"
        keyboardType="phone-pad"
        autoComplete="off"
        testID="client-phone"
      />
      <TextField
        label="Email"
        hint={hasAccount ? 'È quella con cui entra nell’app: la cambia solo il cliente.' : 'Facoltativa.'}
        editable={!hasAccount}
        value={value.email}
        onChangeText={(email) => onChange({ ...value, email })}
        autoCapitalize="none"
        autoCorrect={false}
        inputMode="email"
        keyboardType="email-address"
        autoComplete="off"
        testID="client-email"
      />
      <TextField
        label="Note"
        hint="Come vuole il taglio, preferenze. Se il cliente chiede i suoi dati, legge anche queste. Scrivi di salute o allergie solo se te lo chiede lui."
        value={value.notes}
        onChangeText={(notes) => onChange({ ...value, notes })}
        multiline
        maxLength={1000}
        testID="client-notes"
      />
    </>
  );
}

/** Dal modulo agli argomenti delle mutation: i campi vuoti non si inviano. */
export function clientArgs(draft: ClientDraft) {
  return {
    name: draft.name,
    phone: draft.phone.trim() || undefined,
    email: draft.email.trim() || undefined,
    notes: draft.notes.trim() || undefined,
  };
}
