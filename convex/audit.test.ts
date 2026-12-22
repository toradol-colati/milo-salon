import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, internal } from './_generated/api';
import { at, FIRST_PAGE, MONDAY, setupShop, TUESDAY } from './test.setup';

type Shop = Awaited<ReturnType<typeof setupShop>>;

/** Le frasi del registro, dalla più vecchia. */
async function log(shop: Shop) {
  const result = await shop.milo.query(api.audit.list, { paginationOpts: FIRST_PAGE });
  return result.page.map((entry) => entry.text).reverse();
}

describe('registro delle attività', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(at('2026-12-18', 10));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('racconta in italiano chi ha fatto cosa', async () => {
    const shop = await setupShop();
    const id = await shop.milo.mutation(api.appointments.create, {
      clientId: shop.clients.luca,
      serviceId: shop.services.cut,
      start: at(MONDAY, 9),
    });
    await shop.milo.mutation(api.appointments.reschedule, { id, start: at(TUESDAY, 15, 30) });
    await shop.milo.mutation(api.appointments.update, { id, serviceId: shop.services.cutAndBeard });
    await shop.milo.mutation(api.appointments.update, { id, notes: 'porta il figlio' });
    await shop.milo.mutation(api.appointments.setStatus, { id, status: 'no_show' });
    await shop.milo.mutation(api.clients.update, {
      id: shop.clients.luca,
      name: 'Luca Rossi',
      phone: '333 000 0002',
      notes: 'Preferisce il sabato',
    });
    await shop.milo.mutation(api.blocks.create, {
      start: at(MONDAY, 12),
      end: at(MONDAY, 13),
      allDay: false,
      reason: 'Dentista',
      cancelAppointments: false,
    });
    await shop.milo.mutation(api.services.update, { id: shop.services.cut, durationMinutes: 40 });
    await shop.milo.mutation(api.settings.update, { shopName: 'Da Milo', slotStepMinutes: 30 });

    expect(await log(shop)).toEqual([
      'Nuovo cliente: Luca Rossi',
      'Nuovo cliente: Nicolò Sartori',
      'Nuovo appuntamento: Luca Rossi, lun 21 dic, 9:00, Taglio',
      'Appuntamento spostato: Luca Rossi, da lun 21 dic, 9:00 a mar 22 dic, 15:30',
      'Servizio cambiato in Taglio + barba: Luca Rossi, mar 22 dic, 15:30',
      'Nota dell’appuntamento modificata: Luca Rossi, mar 22 dic, 15:30',
      'Segnata un’assenza: Luca Rossi, mar 22 dic, 15:30',
      'Scheda modificata (telefono, note): Luca Rossi',
      'Orario bloccato: lunedì 21 dicembre, 12:00 – 13:00',
      'Servizio modificato (durata): Taglio',
      'Impostazioni modificate: nome del negozio, passo degli orari',
    ]);
    const result = await shop.milo.query(api.audit.list, { paginationOpts: FIRST_PAGE });
    expect(result.page.every((entry) => entry.actor === 'Milo')).toBe(true);
    expect(Math.abs(result.page[0].at - Date.now())).toBeLessThan(1000);
  });

  it('salvare senza cambiare nulla non scrive righe', async () => {
    const shop = await setupShop();
    const id = await shop.milo.mutation(api.appointments.create, {
      clientId: shop.clients.luca,
      serviceId: shop.services.cut,
      start: at(MONDAY, 9),
      notes: 'x',
    });
    const before = await log(shop);
    await shop.milo.mutation(api.appointments.reschedule, { id, start: at(MONDAY, 9) });
    await shop.milo.mutation(api.appointments.update, { id, serviceId: shop.services.cut, notes: ' x ' });
    await shop.milo.mutation(api.appointments.setStatus, { id, status: 'confirmed' });
    await shop.milo.mutation(api.clients.update, {
      id: shop.clients.luca,
      name: ' Luca  Rossi ',
      phone: '+39 333 0000001',
    });
    await shop.milo.mutation(api.services.update, { id: shop.services.cut, name: 'Taglio', active: true });
    await shop.milo.mutation(api.settings.update, {});
    expect(await log(shop)).toEqual(before);
  });

  it('nelle righe salvate non ci sono nomi, telefoni né testi scritti a mano', async () => {
    const shop = await setupShop();
    const id = await shop.milo.mutation(api.appointments.create, {
      newClient: { name: 'Marco Trevisan', phone: '333 111 2222' },
      serviceId: shop.services.cut,
      start: at(MONDAY, 9),
      notes: 'nota riservata',
    });
    await shop.milo.mutation(api.appointments.update, { id, notes: 'altra nota riservata' });
    await shop.milo.mutation(api.blocks.create, {
      start: at(MONDAY, 12),
      end: at(MONDAY, 13),
      allDay: false,
      reason: 'Visita medica',
      cancelAppointments: false,
    });
    const client = (await shop.milo.query(api.appointments.get, { id }))!.client;
    await shop.milo.mutation(api.clients.update, {
      id: client._id,
      name: 'Marco Trevisan',
      phone: '333 111 2222',
      email: 'marco@example.com',
      notes: 'Allergico',
    });
    await shop.milo.mutation(api.clients.exportData, { id: client._id });
    const trashId = (await shop.milo.mutation(api.clients.remove, { id: client._id }))!;

    const stored = JSON.stringify(
      await shop.t.run(async (ctx) => await ctx.db.query('auditLog').collect()),
    );
    for (const secret of ['Trevisan', '3331112222', 'marco@', 'riservata', 'Allergico', 'Visita']) {
      expect(stored).not.toContain(secret);
    }

    // Finché la scheda è nel cestino il registro sa ancora di chi parla.
    expect(await log(shop)).toContain('Cliente spostato nel cestino con 1 appuntamento: Marco Trevisan');
    // Cancellata per sempre, il nome sparisce anche dalle righe vecchie.
    await shop.milo.mutation(api.trash.erase, { id: trashId });
    const after = await log(shop);
    expect(after.join('\n')).not.toContain('Trevisan');
    expect(after).toContain('Nuovo cliente: un cliente eliminato');
    expect(after).toContain('Dati esportati: un cliente eliminato');
    expect(after.at(-1)).toBe('Scheda di un cliente cancellata per sempre');
  });

  it('dopo aver ripreso una scheda le righe vecchie parlano ancora di quel cliente', async () => {
    const shop = await setupShop();
    const trashId = (await shop.milo.mutation(api.clients.remove, { id: shop.clients.luca }))!;
    await shop.milo.mutation(api.trash.restore, { id: trashId });
    expect(await log(shop)).toEqual([
      'Nuovo cliente: Luca Rossi',
      'Nuovo cliente: Nicolò Sartori',
      'Cliente spostato nel cestino: Luca Rossi',
      'Cliente ripreso dal cestino: Luca Rossi',
    ]);
  });

  it('una chiusura a giorni interi e gli appuntamenti disdetti si leggono nella riga', async () => {
    const shop = await setupShop();
    await shop.milo.mutation(api.appointments.create, {
      clientId: shop.clients.luca,
      serviceId: shop.services.cut,
      start: at(MONDAY, 9),
    });
    const { blockId } = await shop.milo.mutation(api.blocks.create, {
      start: at(MONDAY, 0),
      end: at('2026-12-24', 0),
      allDay: true,
      cancelAppointments: true,
    });
    await shop.milo.mutation(api.blocks.remove, { id: blockId });
    expect((await log(shop)).slice(-2)).toEqual([
      'Chiusura aggiunta: 21 – 23 dicembre, 1 appuntamento disdetto',
      'Chiusura tolta: 21 – 23 dicembre',
    ]);
  });

  it('arriva a pagine, dalla riga più recente', async () => {
    const shop = await setupShop();
    for (let index = 0; index < 5; index++) {
      vi.setSystemTime(Date.now() + 60_000);
      await shop.milo.mutation(api.services.create, { name: `Servizio ${index}`, durationMinutes: 30 });
    }
    const first = await shop.milo.query(api.audit.list, {
      paginationOpts: { numItems: 3, cursor: null },
    });
    expect(first.page.map((entry) => entry.text)).toEqual([
      'Nuovo servizio: Servizio 4',
      'Nuovo servizio: Servizio 3',
      'Nuovo servizio: Servizio 2',
    ]);
    expect(first.isDone).toBe(false);
    const second = await shop.milo.query(api.audit.list, {
      paginationOpts: { numItems: 3, cursor: first.continueCursor },
    });
    expect(second.page.map((entry) => entry.text)).toEqual([
      'Nuovo servizio: Servizio 1',
      'Nuovo servizio: Servizio 0',
      'Nuovo cliente: Nicolò Sartori',
    ]);
  });

  it('gli eventi di accesso entrano nel registro solo per chi lavora in negozio', async () => {
    const shop = await setupShop();
    const before = await log(shop);
    await shop.t.mutation(internal.audit.recordAuth, { userId: 'user-altro', action: 'auth.sign_in' });
    expect(await log(shop)).toEqual(before);
    await shop.t.mutation(internal.audit.recordAuth, { userId: 'user-milo', action: 'auth.sign_in' });
    await shop.t.mutation(internal.audit.recordAuth, { userId: 'user-milo', action: 'auth.password' });
    await shop.t.mutation(internal.audit.recordAuth, { userId: 'user-milo', action: 'auth.two_factor_on' });
    await shop.t.mutation(internal.audit.recordAuth, { userId: 'user-milo', action: 'auth.sessions_revoked' });
    expect((await log(shop)).slice(before.length)).toEqual([
      'Accesso all’app',
      'Password cambiata',
      'Verifica in due passaggi attivata',
      'Uscita da tutti gli altri dispositivi',
    ]);
  });

  it('le righe più vecchie di un anno vengono tolte', async () => {
    const shop = await setupShop();
    vi.setSystemTime(Date.now() + 200 * 24 * 60 * 60 * 1000);
    await shop.milo.mutation(api.services.create, { name: 'Recente', durationMinutes: 30 });
    vi.setSystemTime(Date.now() + 200 * 24 * 60 * 60 * 1000);
    await shop.t.mutation(internal.audit.purge, {});
    expect(await log(shop)).toEqual(['Nuovo servizio: Recente']);
  });
});
