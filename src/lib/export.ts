import { Platform, Share } from 'react-native';

/**
 * Consegna un testo a chi usa l'app: nel browser lo scarica come file, sul
 * telefono apre il foglio di condivisione (messaggi, email, salva su file).
 * Restituisce `false` se il dispositivo non lo permette.
 */
export async function shareText(fileName: string, title: string, text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      const type = fileName.endsWith('.json') ? 'application/json' : 'text/plain';
      const url = URL.createObjectURL(new Blob([text], { type }));
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      return true;
    }
    await Share.share({ title, message: text });
    return true;
  } catch {
    return false;
  }
}

/** Un nome di file senza spazi né accenti: "Nicolò Sartori" → "nicolo-sartori". */
export function fileSlug(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cliente'
  );
}
