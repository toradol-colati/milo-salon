/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accounts from "../accounts.js";
import type * as agenda from "../agenda.js";
import type * as appointments from "../appointments.js";
import type * as audit from "../audit.js";
import type * as auth from "../auth.js";
import type * as blocks from "../blocks.js";
import type * as booking from "../booking.js";
import type * as clients from "../clients.js";
import type * as crons from "../crons.js";
import type * as customer from "../customer.js";
import type * as emails from "../emails.js";
import type * as http from "../http.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_accounts from "../lib/accounts.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_availability from "../lib/availability.js";
import type * as lib_email from "../lib/email.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_notify from "../lib/notify.js";
import type * as lib_passwords from "../lib/passwords.js";
import type * as lib_schedule from "../lib/schedule.js";
import type * as me from "../me.js";
import type * as services from "../services.js";
import type * as settings from "../settings.js";
import type * as setup from "../setup.js";
import type * as signInGuard from "../signInGuard.js";
import type * as trash from "../trash.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accounts: typeof accounts;
  agenda: typeof agenda;
  appointments: typeof appointments;
  audit: typeof audit;
  auth: typeof auth;
  blocks: typeof blocks;
  booking: typeof booking;
  clients: typeof clients;
  crons: typeof crons;
  customer: typeof customer;
  emails: typeof emails;
  http: typeof http;
  "lib/access": typeof lib_access;
  "lib/accounts": typeof lib_accounts;
  "lib/audit": typeof lib_audit;
  "lib/availability": typeof lib_availability;
  "lib/email": typeof lib_email;
  "lib/limits": typeof lib_limits;
  "lib/notify": typeof lib_notify;
  "lib/passwords": typeof lib_passwords;
  "lib/schedule": typeof lib_schedule;
  me: typeof me;
  services: typeof services;
  settings: typeof settings;
  setup: typeof setup;
  signInGuard: typeof signInGuard;
  trash: typeof trash;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
};
