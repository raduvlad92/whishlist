/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as guest_access from "../guest/access.js";
import type * as guest_lists from "../guest/lists.js";
import type * as guest_receipts from "../guest/receipts.js";
import type * as guest_reservations from "../guest/reservations.js";
import type * as guest_sessions from "../guest/sessions.js";
import type * as http from "../http.js";
import type * as lib_shares from "../lib/shares.js";
import type * as lib_slots from "../lib/slots.js";
import type * as owner_account from "../owner/account.js";
import type * as owner_lists from "../owner/lists.js";
import type * as testing from "../testing.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "guest/access": typeof guest_access;
  "guest/lists": typeof guest_lists;
  "guest/receipts": typeof guest_receipts;
  "guest/reservations": typeof guest_reservations;
  "guest/sessions": typeof guest_sessions;
  http: typeof http;
  "lib/shares": typeof lib_shares;
  "lib/slots": typeof lib_slots;
  "owner/account": typeof owner_account;
  "owner/lists": typeof owner_lists;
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
