/** Vero per un indirizzo di forma plausibile. Che esista lo dice solo il codice che ci arriva. */
export function isValidEmail(email: string): boolean {
  return email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
