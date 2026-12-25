/**
 * Il giro del cliente nel browser: sceglie un orario, si registra con il codice
 * arrivato per email, prenota, sposta, disdice, recupera la password, cancella
 * l'account. Poi si guarda che a Milo risulti tutto giusto.
 *
 * Servono, oltre a E2E_EMAIL ed E2E_PASSWORD, le prenotazioni aperte e
 * E2E_MAILBOX: l'indirizzo della casella finta (README, «Prove nel browser»).
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { formatDateLong } from '../shared/format';
import { addDays, dateKeyOf } from '../shared/time';

const MAILBOX = process.env.E2E_MAILBOX ?? '';
const RUN = Date.now().toString(36);
const NAME = `Prova ${RUN}`;
const EMAIL = `prova-${RUN}@example.com`;
const PHONE = `333 ${String(Date.now()).slice(-7)}`;
const PASSWORD = `cliente-${RUN}-uno`;
const NEW_PASSWORD = `cliente-${RUN}-due`;

let page: Page;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  if (MAILBOX === '') throw new Error('Manca E2E_MAILBOX: vedi README, «Prove nel browser».');
  page = await browser.newPage();
});

test.afterAll(async () => {
  await page.close();
});

const tap = (id: string) => page.getByTestId(id).last().click();
const toast = () => page.getByTestId('toast');

async function hold(target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (box === null) throw new Error('Il pulsante da tenere premuto non è a schermo.');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1200);
  await page.mouse.up();
}

async function snap(name: string) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `e2e/.results/schermate/${name}.png` });
}

/** Le email arrivate a questo cliente, dalla più vecchia. */
async function inbox(): Promise<{ subject: string; text: string }[]> {
  const all = (await (await fetch(MAILBOX)).json()) as {
    to: string | string[];
    subject: string;
    text: string;
  }[];
  return all.filter((mail) => [mail.to].flat().includes(EMAIL));
}

/** Aspetta un'email nuova con un codice, e lo legge. */
async function nextCode(after: number): Promise<string> {
  await expect.poll(async () => (await inbox()).length, { timeout: 15_000 }).toBeGreaterThan(after);
  const code = /\b\d{6}\b/.exec((await inbox()).at(-1)?.text ?? '')?.[0];
  if (code === undefined) throw new Error('Nell’email non c’è un codice.');
  return code;
}

/**
 * Un orario della settimana prossima: lontano abbastanza da poterlo poi
 * spostare e disdire, a qualunque ora si lancino le prove.
 */
async function pickFreeSlot(position: 'first' | 'last') {
  if (await page.getByTestId('week-next').isEnabled()) await tap('week-next');
  await page.locator('[data-testid^="free-"]')[position]().click();
}

/**
 * Apre l'app da un indirizzo interno. `expo serve` risponde solo alla radice
 * (un vero hosting no): si parte da lì e si cambia indirizzo prima che l'app lo legga.
 */
async function openAt(target: Page, path: string) {
  await target.addInitScript(() => {
    const wanted = new URLSearchParams(location.search).get('open');
    if (wanted !== null) history.replaceState(null, '', wanted);
  });
  await target.goto(`/?open=${encodeURIComponent(path)}`);
}

test('da ospite: si sceglie l’orario, ci si registra, e la scelta è ancora lì', async () => {
  await page.goto('/');
  await expect(page.getByTestId('welcome-book')).toBeVisible({ timeout: 20_000 });
  await snap('c01-benvenuto');
  await tap('welcome-book');
  await page.locator('[data-testid^="book-service-"]').first().click();
  await pickFreeSlot('first');
  await snap('c02-prenota');
  const chosen = await page.getByTestId('book-summary').textContent();
  await tap('book-confirm');

  await page.getByTestId('profile-name').fill(NAME);
  await page.getByTestId('profile-phone').fill(PHONE);
  await page.getByTestId('sign-up-email').fill(EMAIL);
  await page.getByTestId('sign-up-password').fill(PASSWORD);
  await expect(page.getByTestId('sign-up-submit')).toBeDisabled();
  await page.getByRole('switch').click();
  await snap('c03-registrazione');
  await tap('sign-up-submit');
  await expect(page.getByTestId('email-code')).toBeVisible();
  await snap('c04-codice');
  await page.getByTestId('email-code').fill(await nextCode(0));

  await expect(page.getByTestId('book-summary')).toHaveText(chosen ?? '', { timeout: 20_000 });
  await expect(page.getByTestId('book-confirm')).toContainText('Prenota');
  await tap('book-confirm');
  await expect(toast()).toContainText('Prenotato');
  await expect(page.getByTestId('customer-upcoming')).toBeVisible();
  await snap('c05-i-miei-appuntamenti');
});

test('l’appuntamento si sposta e si disdice', async () => {
  await tap('customer-upcoming');
  await expect(page.getByTestId('customer-move')).toBeVisible();
  await snap('c06-appuntamento');
  await tap('customer-move');
  await pickFreeSlot('last');
  await snap('c07-sposta');
  await tap('customer-move-save');
  await expect(toast()).toContainText('spostato');
  await expect(page.getByTestId('customer-cancel')).toBeVisible();
  await hold(page.getByTestId('customer-cancel'));
  await expect(toast()).toContainText('disdetto');
  await expect(page.getByTestId('customer-upcoming')).toHaveCount(0);
});

test('un cliente non entra nelle schermate di Milo', async () => {
  for (const path of ['/clients', '/settings', '/settings/activity']) {
    await openAt(page, path);
    await expect(page.getByTestId('customer-profile')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('tab-clients')).toHaveCount(0);
  }
});

test('password dimenticata: con il codice se ne sceglie una nuova', async () => {
  await tap('customer-profile');
  await expect(page.getByTestId('profile-name')).toHaveValue(NAME);
  await snap('c08-profilo');
  await tap('profile-sign-out');
  await tap('welcome-sign-in');
  await tap('sign-in-forgot');
  const before = (await inbox()).length;
  await page.getByTestId('forgot-email').fill(EMAIL);
  await page.getByTestId('forgot-password').fill(NEW_PASSWORD);
  await snap('c09-password-dimenticata');
  await tap('forgot-submit');
  await page.getByTestId('email-code').fill(await nextCode(before));
  await expect(page.getByTestId('customer-profile')).toBeVisible({ timeout: 20_000 });
});

test('Milo vede la scheda, l’account e chi ha prenotato', async ({ browser }) => {
  const context = await browser.newContext();
  const milo = await context.newPage();
  await milo.goto('/');
  await milo.getByTestId('welcome-sign-in').click();
  await milo.getByTestId('sign-in-email').fill(process.env.E2E_EMAIL ?? '');
  await milo.getByTestId('sign-in-password').fill(process.env.E2E_PASSWORD ?? '');
  await milo.getByTestId('sign-in-submit').click();
  await expect(milo.getByTestId('agenda-title')).toBeVisible({ timeout: 20_000 });
  await milo.getByTestId('tab-clients').click();
  await milo.getByTestId('clients-search').fill(NAME);
  await milo.getByTestId(`client-${NAME}`).click();
  await expect(milo.getByText('Con questa email entra nell’app')).toBeVisible();
  await expect(milo.getByText('Può prenotare da solo')).toBeVisible();
  await milo.waitForTimeout(400);
  await milo.screenshot({ path: 'e2e/.results/schermate/c10-milo-scheda.png', fullPage: true });
  await openAt(milo, '/settings/booking');
  await expect(milo.getByTestId('booking-save')).toBeVisible({ timeout: 20_000 });
  await milo.waitForTimeout(400);
  await milo.screenshot({ path: 'e2e/.results/schermate/c11-milo-prenotazioni.png' });
  await openAt(milo, '/settings/rules');
  await expect(milo.getByTestId('rules-reminder-24')).toBeVisible({ timeout: 20_000 });

  // Scrivendo a mano nome e numero di chi ha un account, l'app chiede se è la stessa persona.
  await openAt(milo, '/appointment/new');
  await milo.getByTestId('client-search').fill(PHONE);
  await expect(milo.getByTestId(`client-option-${NAME}`)).toContainText('ha un account');
  await milo.getByTestId('client-option-new').click();
  await milo.getByTestId('new-client-name').fill(NAME);
  const slot = milo.locator('[data-testid^="slot-"]').first();
  let day = dateKeyOf(Date.now());
  for (let attempt = 0; attempt < 10; attempt += 1) {
    day = addDays(day, 1);
    await milo.getByTestId('appointment-change-day').click();
    const cell = milo.getByRole('button', { name: formatDateLong(day), exact: true });
    if (!(await cell.isVisible())) await milo.getByLabel('Mese successivo').click();
    await cell.click();
    if (await slot.isVisible().catch(() => false)) break;
  }
  await slot.click();
  await milo.getByTestId('appointment-save').click();
  await expect(milo.getByTestId('appointment-same-client')).toBeVisible();
  await milo.waitForTimeout(400);
  await milo.screenshot({ path: 'e2e/.results/schermate/c12-milo-stessa-persona.png' });
  await milo.getByTestId('appointment-other-client').click();
  await expect(milo.getByTestId('toast')).toContainText('Appuntamento salvato');
  await context.close();
});

test('il cliente cancella il suo account e tutto sparisce', async () => {
  await tap('customer-profile');
  await tap('delete-account');
  await page.getByTestId('delete-account-password').fill(NEW_PASSWORD);
  await hold(page.getByTestId('delete-account-confirm'));
  await expect(page.getByTestId('welcome-sign-in')).toBeVisible({ timeout: 20_000 });
  await tap('welcome-sign-in');
  await page.getByTestId('sign-in-email').fill(EMAIL);
  await page.getByTestId('sign-in-password').fill(NEW_PASSWORD);
  await tap('sign-in-submit');
  await expect(page.getByText('Email o password non corretti.')).toBeVisible();
});
