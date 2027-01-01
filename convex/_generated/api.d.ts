/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as coordination_gifts from "../coordination/gifts.js";
import type * as coordination_targets from "../coordination/targets.js";
import type * as crons from "../crons.js";
import type * as guest_access from "../guest/access.js";
import type * as guest_attempts from "../guest/attempts.js";
import type * as guest_contacts from "../guest/contacts.js";
import type * as guest_lists from "../guest/lists.js";
import type * as guest_pictures from "../guest/pictures.js";
import type * as guest_pledges from "../guest/pledges.js";
import type * as guest_receipts from "../guest/receipts.js";
import type * as guest_recovery from "../guest/recovery.js";
import type * as guest_reports from "../guest/reports.js";
import type * as guest_reservations from "../guest/reservations.js";
import type * as guest_reveals from "../guest/reveals.js";
import type * as guest_sessions from "../guest/sessions.js";
import type * as guest_shown from "../guest/shown.js";
import type * as guest_translations from "../guest/translations.js";
import type * as health from "../health.js";
import type * as http from "../http.js";
import type * as jobs_backup from "../jobs/backup.js";
import type * as jobs_consistency from "../jobs/consistency.js";
import type * as jobs_deletion from "../jobs/deletion.js";
import type * as jobs_figures from "../jobs/figures.js";
import type * as jobs_lookups from "../jobs/lookups.js";
import type * as jobs_pictures from "../jobs/pictures.js";
import type * as jobs_restored from "../jobs/restored.js";
import type * as jobs_retention from "../jobs/retention.js";
import type * as jobs_shopPictures from "../jobs/shopPictures.js";
import type * as jobs_translations from "../jobs/translations.js";
import type * as lib_contacts from "../lib/contacts.js";
import type * as lib_faults from "../lib/faults.js";
import type * as lib_happened from "../lib/happened.js";
import type * as lib_held from "../lib/held.js";
import type * as lib_jobRuns from "../lib/jobRuns.js";
import type * as lib_operators from "../lib/operators.js";
import type * as lib_pauses from "../lib/pauses.js";
import type * as lib_pictures from "../lib/pictures.js";
import type * as lib_pledges from "../lib/pledges.js";
import type * as lib_removals from "../lib/removals.js";
import type * as lib_seen from "../lib/seen.js";
import type * as lib_shares from "../lib/shares.js";
import type * as lib_shopPages from "../lib/shopPages.js";
import type * as lib_slots from "../lib/slots.js";
import type * as lib_translations from "../lib/translations.js";
import type * as lib_validators from "../lib/validators.js";
import type * as lib_wishes from "../lib/wishes.js";
import type * as mail_letters from "../mail/letters.js";
import type * as mail_outbox from "../mail/outbox.js";
import type * as mail_resend from "../mail/resend.js";
import type * as mail_settings from "../mail/settings.js";
import type * as owner_account from "../owner/account.js";
import type * as owner_data from "../owner/data.js";
import type * as owner_imports from "../owner/imports.js";
import type * as owner_input from "../owner/input.js";
import type * as owner_lists from "../owner/lists.js";
import type * as owner_pictures from "../owner/pictures.js";
import type * as owner_privateIdeas from "../owner/privateIdeas.js";
import type * as owner_profiles from "../owner/profiles.js";
import type * as owner_removal from "../owner/removal.js";
import type * as owner_shares from "../owner/shares.js";
import type * as owner_shopPages from "../owner/shopPages.js";
import type * as owner_translations from "../owner/translations.js";
import type * as owner_wishes from "../owner/wishes.js";
import type * as support_access from "../support/access.js";
import type * as support_desk from "../support/desk.js";
import type * as testing from "../testing.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "coordination/gifts": typeof coordination_gifts;
  "coordination/targets": typeof coordination_targets;
  crons: typeof crons;
  "guest/access": typeof guest_access;
  "guest/attempts": typeof guest_attempts;
  "guest/contacts": typeof guest_contacts;
  "guest/lists": typeof guest_lists;
  "guest/pictures": typeof guest_pictures;
  "guest/pledges": typeof guest_pledges;
  "guest/receipts": typeof guest_receipts;
  "guest/recovery": typeof guest_recovery;
  "guest/reports": typeof guest_reports;
  "guest/reservations": typeof guest_reservations;
  "guest/reveals": typeof guest_reveals;
  "guest/sessions": typeof guest_sessions;
  "guest/shown": typeof guest_shown;
  "guest/translations": typeof guest_translations;
  health: typeof health;
  http: typeof http;
  "jobs/backup": typeof jobs_backup;
  "jobs/consistency": typeof jobs_consistency;
  "jobs/deletion": typeof jobs_deletion;
  "jobs/figures": typeof jobs_figures;
  "jobs/lookups": typeof jobs_lookups;
  "jobs/pictures": typeof jobs_pictures;
  "jobs/restored": typeof jobs_restored;
  "jobs/retention": typeof jobs_retention;
  "jobs/shopPictures": typeof jobs_shopPictures;
  "jobs/translations": typeof jobs_translations;
  "lib/contacts": typeof lib_contacts;
  "lib/faults": typeof lib_faults;
  "lib/happened": typeof lib_happened;
  "lib/held": typeof lib_held;
  "lib/jobRuns": typeof lib_jobRuns;
  "lib/operators": typeof lib_operators;
  "lib/pauses": typeof lib_pauses;
  "lib/pictures": typeof lib_pictures;
  "lib/pledges": typeof lib_pledges;
  "lib/removals": typeof lib_removals;
  "lib/seen": typeof lib_seen;
  "lib/shares": typeof lib_shares;
  "lib/shopPages": typeof lib_shopPages;
  "lib/slots": typeof lib_slots;
  "lib/translations": typeof lib_translations;
  "lib/validators": typeof lib_validators;
  "lib/wishes": typeof lib_wishes;
  "mail/letters": typeof mail_letters;
  "mail/outbox": typeof mail_outbox;
  "mail/resend": typeof mail_resend;
  "mail/settings": typeof mail_settings;
  "owner/account": typeof owner_account;
  "owner/data": typeof owner_data;
  "owner/imports": typeof owner_imports;
  "owner/input": typeof owner_input;
  "owner/lists": typeof owner_lists;
  "owner/pictures": typeof owner_pictures;
  "owner/privateIdeas": typeof owner_privateIdeas;
  "owner/profiles": typeof owner_profiles;
  "owner/removal": typeof owner_removal;
  "owner/shares": typeof owner_shares;
  "owner/shopPages": typeof owner_shopPages;
  "owner/translations": typeof owner_translations;
  "owner/wishes": typeof owner_wishes;
  "support/access": typeof support_access;
  "support/desk": typeof support_desk;
  testing: typeof testing;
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

export declare const components: {};
