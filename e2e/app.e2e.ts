/**
 * Il giro completo dell'app nel browser, in fila: accesso, agenda, clienti,
 * cestino, appuntamenti, registro, verifica in due passaggi, due dispositivi.
 * Ogni prova usa un cliente creato apposta e lo cancella alla fine.
 *
 * Servono E2E_EMAIL ed E2E_PASSWORD di un account di prova: mai quello vero
 * di Milo, perché qui la verifica in due passaggi viene accesa e spenta.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { formatDateLong } from '../shared/format';
import { addDays, dateKeyOf } from '../shared/time';

const EMAIL = process.env.E2E_EMAIL ?? '';
const PASSWORD = process.env.E2E_PASSWORD ?? '';
const CLIENT = `Prova ${Date.now().toString(36)}`;

let page: Page;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  if (EMAIL === '' || PASSWORD === '') {
    throw new Error('Mancano E2E_EMAIL ed E2E_PASSWORD: vedi README, «Prove nel browser».');
  }
  page = await browser.newPage();
});

test.afterAll(async () => {
  await page.close();
});

const tap = (id: string) => page.getByTestId(id).first().click();
const toast = () => page.getByTestId('toast');

/** Tiene premuto finché la barra del pulsante si riempie. */
async function hold(target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (box === null) throw new Error('Il pulsante da tenere premuto non è a schermo.');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1200);
  await page.mouse.up();
}

/** Una fotografia della schermata, in e2e/.results/schermate: per vedere com'è l'app adesso. */
async function snap(name: string) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `e2e/.results/schermate/${name}.png` });
}

async function signIn() {
  await tap('welcome-sign-in');
  await page.getByTestId('sign-in-email').fill(EMAIL);
  await page.getByTestId('sign-in-password').fill(PASSWORD);
  await tap('sign-in-submit');
}

/** Torna alle sezioni principali da qualunque schermata interna. */
async function home() {
  while (!(await page.getByTestId('tab-index').isVisible())) {
    await page.getByLabel(/^(Indietro|Chiudi)$/).last().click();
    await page.waitForTimeout(300);
  }
}

async function openClient() {
  await home();
  await tap('tab-clients');
  await page.getByTestId('clients-search').fill(CLIENT);
  await tap(`client-${CLIENT}`);
  await expect(page.getByTestId('client-remove')).toBeVisible();
}

/** Il codice di 6 cifre che darebbe un'app di autenticazione per questa chiave. */
async function totp(key: string): Promise<string> {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of key.replace(/[\s=]/g, '').toUpperCase()) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  }
  const secret = new Uint8Array(Math.floor(bits.length / 8));
  for (let index = 0; index < secret.length; index += 1) {
    secret[index] = Number.parseInt(bits.slice(index * 8, index * 8 + 8), 2);
  }
  // Il contatore dei mezzi minuti, su 8 byte: i primi 4 restano a zero.
  const counter = new DataView(new ArrayBuffer(8));
  counter.setUint32(4, Math.floor(Date.now() / 30_000));
  const hmacKey = await crypto.subtle.importKey(
    'raw',
    secret,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const digest = new DataView(await crypto.subtle.sign('HMAC', hmacKey, counter));
  const offset = digest.getUint8(digest.byteLength - 1) & 0xf;
  return String((digest.getUint32(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

test('accesso: un errore si spiega, le credenziali giuste aprono l’agenda', async () => {
  await page.goto('/');
  await tap('welcome-sign-in');
  await expect(page.getByTestId('sign-in-email')).toBeVisible({ timeout: 20_000 });
  await snap('01-accesso');
  // Un'email che non esiste: così i tentativi sbagliati non contano per l'account di prova.
  await page.getByTestId('sign-in-email').fill('nessuno@example.com');
  await page.getByTestId('sign-in-password').fill('una-password-qualsiasi');
  await tap('sign-in-submit');
  await expect(page.getByText('Email o password non corretti.')).toBeVisible();

  await page.getByTestId('sign-in-email').fill(EMAIL);
  await page.getByTestId('sign-in-password').fill(PASSWORD);
  await tap('sign-in-submit');
  await expect(page.getByTestId('agenda-title')).toBeVisible({ timeout: 20_000 });
  await snap('02-agenda-giorno');
});

test('agenda: giorno e settimana, e la barra in basso porta alle altre sezioni', async () => {
  await tap('segment-week');
  await expect(page.locator('[data-testid^="week-column-"]')).toHaveCount(7);
  await snap('03-agenda-settimana');
  await tap('segment-day');

  await tap('tab-blocks');
  await expect(page.getByTestId('blocks-new-hours')).toBeVisible();
  await snap('04-chiusure');
  await tap('tab-settings');
  await expect(page.getByTestId('settings-security')).toBeVisible();
  await snap('05-impostazioni');
  await tap('tab-clients');
  await expect(page.getByTestId('clients-search')).toBeVisible();
  await snap('06-clienti');
});

test('cliente: si crea, si elimina tenendo premuto, e «Annulla» lo riporta', async () => {
  await tap('clients-add');
  await page.getByTestId('client-name').fill(CLIENT);
  await tap('client-save');
  await expect(toast()).toContainText('Cliente aggiunto');

  await openClient();
  await snap('07-scheda-cliente');
  // Un tocco solo non basta: prepara il pulsante, non elimina.
  await tap('client-remove');
  await expect(page.getByTestId('client-remove')).toContainText('Tocca ancora per confermare');
  await page.waitForTimeout(4500);
  await expect(page.getByTestId('client-remove')).toContainText('Elimina cliente');

  await hold(page.getByTestId('client-remove'));
  await expect(toast()).toContainText('è nel cestino');
  await tap('toast-action');
  await expect(toast()).toContainText('è di nuovo in rubrica');
  await expect(page.getByTestId(`client-${CLIENT}`)).toBeVisible();
});

test('appuntamento: si prende, si disdice tenendo premuto, e «Annulla» lo rimette', async () => {
  await openClient();
  await tap('client-book');
  // Il primo giorno, da domani in poi, che ha un orario libero.
  let day = dateKeyOf(Date.now());
  const slot = page.locator('[data-testid^="slot-"]').first();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    day = addDays(day, 1);
    await tap('appointment-change-day');
    const cell = page.getByRole('button', { name: formatDateLong(day), exact: true });
    if (!(await cell.isVisible())) await page.getByLabel('Mese successivo').click();
    await cell.click();
    if (await slot.isVisible().catch(() => false)) break;
  }
  await slot.click();
  await snap('08-nuovo-appuntamento');
  await tap('appointment-save');
  await expect(toast()).toContainText('Appuntamento salvato');

  // Il modulo si chiude sulla scheda del cliente, che ha già l'appuntamento nello storico.
  await page.getByText('Confermato').first().click();
  await expect(page.getByTestId('appointment-cancel')).toBeVisible();
  await snap('09-appuntamento');
  await hold(page.getByTestId('appointment-cancel'));
  await expect(toast()).toContainText('Disdetto');
  await tap('toast-action');
  await expect(toast()).toContainText('di nuovo confermato');
});

test('cestino: la scheda eliminata si riprende, poi si cancella per sempre', async () => {
  await openClient();
  await hold(page.getByTestId('client-remove'));
  await expect(toast()).toContainText('è nel cestino');

  await home();
  await tap('tab-settings');
  await tap('settings-trash');
  await tap(`trash-${CLIENT}`);
  await snap('10-cestino');
  await tap('trash-restore');
  await expect(toast()).toContainText('è di nuovo in rubrica');
  await tap('toast-action');
  // Tornato con il suo appuntamento.
  await expect(page.getByText('1 appuntamento', { exact: true })).toBeVisible();

  await hold(page.getByTestId('client-remove'));
  await expect(toast()).toContainText('è nel cestino');
  await home();
  await tap('tab-settings');
  await tap('settings-trash');
  await tap(`trash-${CLIENT}`);
  await hold(page.getByTestId('trash-erase'));
  await expect(toast()).toContainText('cancellato per sempre');
  await expect(page.getByTestId(`trash-${CLIENT}`)).toHaveCount(0);
});

test('registro: quello che è appena successo è scritto, senza il nome cancellato', async () => {
  await home();
  await tap('tab-settings');
  await tap('settings-activity');
  await expect(page.getByTestId('activity-entry').first()).toBeVisible();
  await expect(page.getByText('Scheda di un cliente cancellata per sempre').first()).toBeVisible();
  // Le righe che parlavano di lui restano, ma senza il nome: «un cliente eliminato».
  await expect(page.getByTestId('activity-entry').filter({ hasText: CLIENT })).toHaveCount(0);
  await expect(
    page.getByTestId('activity-entry').filter({ hasText: 'un cliente eliminato' }).first(),
  ).toBeVisible();
  await snap('11-registro');
});

test('verifica in due passaggi: si attiva, serve per rientrare, si disattiva', async () => {
  await home();
  await tap('tab-settings');
  await tap('settings-security');
  await snap('12-sicurezza');
  await tap('security-two-factor');
  await page.getByTestId('two-factor-password').fill(PASSWORD);
  await tap('two-factor-enable');
  const key = (await page.getByTestId('two-factor-key').textContent()) ?? '';
  await snap('13-due-passaggi-chiave');
  await page.getByTestId('two-factor-code').fill(await totp(key));
  // L'ultima cifra conferma da sola: compaiono i codici di riserva.
  await expect(page.getByTestId('two-factor-done')).toBeVisible();
  await snap('14-due-passaggi-codici');
  await tap('two-factor-done');
  await expect(page.getByTestId('security-two-factor')).toContainText('Attiva');

  // Uscire e rientrare: adesso la password non basta.
  await home();
  await tap('settings-sign-out');
  await tap('dialog-confirm');
  await signIn();
  await expect(page.getByTestId('sign-in-code')).toBeVisible();
  await snap('15-accesso-codice');
  await page.getByTestId('sign-in-code').fill(await totp(key));
  await expect(page.getByTestId('agenda-title')).toBeVisible({ timeout: 20_000 });

  await tap('tab-settings');
  await tap('settings-security');
  await tap('security-two-factor');
  await page.getByTestId('two-factor-password').fill(PASSWORD);
  await hold(page.getByTestId('two-factor-disable'));
  await expect(toast()).toContainText('disattivata');
  await expect(page.getByTestId('security-two-factor')).toContainText('Non attiva');
});

test('due dispositivi: quello scollegato torna subito all’accesso, e sa perché', async ({ browser }) => {
  // Un secondo dispositivo entra e resta sulla rubrica, con i dati dei clienti a schermo.
  const context = await browser.newContext();
  const other = await context.newPage();
  await other.goto('/');
  await other.getByTestId('welcome-sign-in').click();
  await other.getByTestId('sign-in-email').fill(EMAIL);
  await other.getByTestId('sign-in-password').fill(PASSWORD);
  await other.getByTestId('sign-in-submit').click();
  await expect(other.getByTestId('agenda-title')).toBeVisible({ timeout: 20_000 });
  await other.getByTestId('tab-clients').click();
  await expect(other.getByTestId('clients-search')).toBeVisible();

  // Il primo lo scollega.
  await home();
  await tap('tab-settings');
  await tap('settings-security');
  await hold(page.getByTestId('security-revoke'));
  await expect(toast()).toContainText('scollegati');

  // L'altro si ritrova fuori senza aver toccato nulla.
  await expect(other.getByText('Questo dispositivo è stato scollegato')).toBeVisible({
    timeout: 10_000,
  });
  await expect(other.getByTestId('welcome-sign-in')).toBeVisible();
  await expect(other.getByTestId('clients-search')).toBeHidden();
  await other.screenshot({ path: 'e2e/.results/schermate/16-scollegato.png' });
  await context.close();

  // Il primo continua a lavorare.
  await home();
  await tap('tab-clients');
  await expect(page.getByTestId('clients-search')).toBeVisible();
});
