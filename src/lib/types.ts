import type { FunctionReturnType } from 'convex/server';

import type { api } from '@convex/_generated/api';

/** I dati così come arrivano dal server, per non riscriverne la forma a mano. */
export type Agenda = FunctionReturnType<typeof api.agenda.range>;
export type AgendaAppointment = Agenda['appointments'][number];
export type AgendaBlock = Agenda['blocks'][number];
export type AppointmentStatus = AgendaAppointment['status'];
export type Service = FunctionReturnType<typeof api.services.list>[number];
export type Client = FunctionReturnType<typeof api.clients.suggest>[number];
export type Settings = FunctionReturnType<typeof api.settings.get>;
export type ShopWindow = FunctionReturnType<typeof api.booking.shop>;
export type CustomerAppointment = FunctionReturnType<
  typeof api.customer.appointments
>['upcoming'][number];
