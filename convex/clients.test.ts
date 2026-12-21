import { describe, expect, it } from 'vitest';

import { api } from './_generated/api';
import { at, expectAppError, MONDAY, setupShop, TUESDAY } from './test.setup';

describe('clients', () => {
  it('salva nome, telefono normalizzato, email e note ripuliti', async () => {
    const shop = await setupShop();
    const id = await shop.milo.mutation(api.clients.create, {
      name: '  Andrea   Pavan ',
      phone: '0039 333 444 5566',
      email: ' Andrea@Example.COM ',
      notes: '  Allergico al lattice  ',
    });
    const record = await shop.milo.query(api.clients.get, { id });
    expect(record?.client).toMatchObject({
      name: 'Andrea Pavan',
      phone: '+393334445566',
      email: 'andrea@example.com',
      notes: 'Allergico al lattice',
      noShowCount: 0,
    });
    expect(record?.history).toEqual([]);
  });

  it('non accetta due schede con lo stesso numero', async () => {
    const shop = await setupShop();
    const message = await expectAppError(
      shop.milo.mutation(api.clients.create, { name: 'Luca R.', phone: '+39 333 0000001' }),
      'INVALID',
    );
    expect(message).toContain('Luca Rossi');
    await expectAppError(
      shop.milo.mutation(api.clients.update, {
        id: shop.clients.nicolo,
        name: 'Nicolò Sartori',
        phone: '3330000001',
      }),
      'INVALID',
    );
    // Salvare di nuovo la propria scheda con il proprio numero va bene.
    await shop.milo.mutation(api.clients.update, {
      id: shop.clients.luca,
      name: 'Luca Rossi',
      phone: '333 000 0001',
    });
    // Più clienti senza numero possono convivere.
    await shop.milo.mutation(api.clients.create, { name: 'Senza Numero' });
    await shop.milo.mutation(api.clients.create, { name: 'Senza Numero' });
  });

  it('rifiuta dati non validi', async () => {
    const shop = await setupShop();
    const create = (input: { name: string; phone?: string; email?: string; notes?: string }) =>
      shop.milo.mutation(api.clients.create, input);
    await expectAppError(create({ name: '  ' }), 'INVALID');
    await expectAppError(create({ name: 'x'.repeat(61) }), 'INVALID');
    await expectAppError(create({ name: 'Mario', phone: '123' }), 'INVALID');
    await expectAppError(create({ name: 'Mario', email: 'non-una-email' }), 'INVALID');
    await expectAppError(create({ name: 'Mario', notes: 'x'.repeat(1001) }), 'INVALID');
    expect(await shop.milo.query(api.clients.list, { search: '' })).toHaveLength(2);
  });

  it('l’elenco è in ordine alfabetico', async () => {
    const shop = await setupShop();
    await shop.milo.mutation(api.clients.create, { name: 'andrea Pavan' });
    await shop.milo.mutation(api.clients.create, { name: 'Élia Zorzi' });
    const names = (await shop.milo.query(api.clients.list, { search: '' })).map((c) => c.name);
    expect(names).toEqual(['andrea Pavan', 'Élia Zorzi', 'Luca Rossi', 'Nicolò Sartori']);
  });

  it('cerca per nome, cognome, inizio di parola, senza badare ad accenti e maiuscole', async () => {
    const shop = await setupShop();
    const search = async (text: string) =>
      (await shop.milo.query(api.clients.list, { search: text })).map((c) => c.name);
    expect(await search('luca')).toEqual(['Luca Rossi']);
    expect(await search('ROSSI')).toEqual(['Luca Rossi']);
    expect(await search('nic')).toEqual(['Nicolò Sartori']);
    expect(await search('nicolò')).toEqual(['Nicolò Sartori']);
    expect(await search('nicolo')).toEqual(['Nicolò Sartori']);
    expect(await search('NICOLO')).toEqual(['Nicolò Sartori']);
    expect(await search('Nicolo Sar')).toEqual(['Nicolò Sartori']);
    expect(await search('zzz')).toEqual([]);
  });

  it('cerca per numero di telefono, con o senza prefisso e spazi', async () => {
    const shop = await setupShop();
    const search = async (text: string) =>
      (await shop.milo.query(api.clients.list, { search: text })).map((c) => c.name);
    expect(await search('3330000001')).toEqual(['Luca Rossi']);
    expect(await search('333 000')).toEqual(['Luca Rossi']);
    expect(await search('+39 333 0000001')).toEqual(['Luca Rossi']);
    expect(await search('999')).toEqual([]);
  });

  it('cerca un numero anche dalle ultime cifre', async () => {
    const shop = await setupShop();
    await shop.milo.mutation(api.clients.create, { name: 'Paolo Villa', phone: '347 111 2288' });
    await shop.milo.mutation(api.clients.create, { name: 'Jean Dupont', phone: '+33 6 12 34 56 78' });
    const search = async (text: string) =>
      (await shop.milo.query(api.clients.list, { search: text })).map((c) => c.name);
    expect(await search('2288')).toEqual(['Paolo Villa']);
    expect(await search('112288')).toEqual(['Paolo Villa']);
    expect(await search('22 88')).toEqual(['Paolo Villa']);
    expect(await search('0001')).toEqual(['Luca Rossi']);
    // Anche i numeri esteri, con o senza prefisso.
    expect(await search('5678')).toEqual(['Jean Dupont']);
    expect(await search('+33 6 12')).toEqual(['Jean Dupont']);
    expect(await search('8822')).toEqual([]);
  });

  it('la ricerca segue le modifiche alla scheda', async () => {
    const shop = await setupShop();
    await shop.milo.mutation(api.clients.update, {
      id: shop.clients.nicolo,
      name: 'Nicola Sartori',
      phone: '347 1112223',
    });
    const search = async (text: string) =>
      (await shop.milo.query(api.clients.list, { search: text })).map((c) => c.name);
    expect(await search('nicola')).toEqual(['Nicola Sartori']);
    expect(await search('347111')).toEqual(['Nicola Sartori']);
    // Togliere telefono, email e note li cancella davvero.
    await shop.milo.mutation(api.clients.update, { id: shop.clients.nicolo, name: 'Nicola Sartori' });
    const record = await shop.milo.query(api.clients.get, { id: shop.clients.nicolo });
    expect(record?.client.phone).toBe('');
    expect(record?.client.email).toBeUndefined();
    expect(await search('347111')).toEqual([]);
  });

  it('lo storico parte dall’appuntamento più recente e include quelli disdetti', async () => {
    const shop = await setupShop();
    const book = (start: number) =>
      shop.milo.mutation(api.appointments.create, {
        clientId: shop.clients.luca,
        serviceId: shop.services.cut,
        start,
      });
    const first = await book(at(MONDAY, 9));
    const second = await book(at(TUESDAY, 9));
    await shop.milo.mutation(api.appointments.setStatus, { id: first, status: 'cancelled_by_shop' });
    const record = await shop.milo.query(api.clients.get, { id: shop.clients.luca });
    expect(record?.history).toEqual([
      { _id: second, start: at(TUESDAY, 9), end: at(TUESDAY, 9, 30), status: 'confirmed', serviceName: 'Taglio' },
      { _id: first, start: at(MONDAY, 9), end: at(MONDAY, 9, 30), status: 'cancelled_by_shop', serviceName: 'Taglio' },
    ]);
    // Lo storico di un altro cliente resta vuoto.
    expect((await shop.milo.query(api.clients.get, { id: shop.clients.nicolo }))?.history).toEqual([]);
  });

  it('cancellare un cliente cancella anche i suoi appuntamenti, e solo quelli', async () => {
    const shop = await setupShop();
    const book = (client: 'luca' | 'nicolo', start: number) =>
      shop.milo.mutation(api.appointments.create, {
        clientId: shop.clients[client],
        serviceId: shop.services.cut,
        start,
      });
    await book('luca', at(MONDAY, 9));
    await book('luca', at(TUESDAY, 9));
    const kept = await book('nicolo', at(MONDAY, 10));
    await shop.milo.mutation(api.clients.remove, { id: shop.clients.luca });

    expect(await shop.milo.query(api.clients.get, { id: shop.clients.luca })).toBeNull();
    const remaining = await shop.t.run(async (ctx) => await ctx.db.query('appointments').collect());
    expect(remaining.map((appointment) => appointment._id)).toEqual([kept]);
    // L'orario liberato torna prenotabile.
    await book('nicolo', at(MONDAY, 9));
    // Cancellare due volte non dà errore.
    await shop.milo.mutation(api.clients.remove, { id: shop.clients.luca });
  });
});
