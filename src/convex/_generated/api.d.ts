/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as ads from "../ads.js";
import type * as ai from "../ai.js";
import type * as auth from "../auth.js";
import type * as automation from "../automation.js";
import type * as backup from "../backup.js";
import type * as backupData from "../backupData.js";
import type * as backupTables from "../backupTables.js";
import type * as campaigns from "../campaigns.js";
import type * as channelKeys from "../channelKeys.js";
import type * as channelPolicy from "../channelPolicy.js";
import type * as channelPush from "../channelPush.js";
import type * as channels from "../channels.js";
import type * as chat from "../chat.js";
import type * as contracts from "../contracts.js";
import type * as controlPanel from "../controlPanel.js";
import type * as crons from "../crons.js";
import type * as email from "../email.js";
import type * as employers from "../employers.js";
import type * as facebook from "../facebook.js";
import type * as facebookStore from "../facebookStore.js";
import type * as fileForward from "../fileForward.js";
import type * as fileQueueInternal from "../fileQueueInternal.js";
import type * as fileQueueMutations from "../fileQueueMutations.js";
import type * as finance from "../finance.js";
import type * as followups from "../followups.js";
import type * as http from "../http.js";
import type * as ingest from "../ingest.js";
import type * as ingestCatalog from "../ingestCatalog.js";
import type * as ingestParsers from "../ingestParsers.js";
import type * as internal_ from "../internal.js";
import type * as jobApplications from "../jobApplications.js";
import type * as matching from "../matching.js";
import type * as notifications from "../notifications.js";
import type * as offers from "../offers.js";
import type * as openwa from "../openwa.js";
import type * as operations from "../operations.js";
import type * as payments from "../payments.js";
import type * as platformExpiry from "../platformExpiry.js";
import type * as promotions from "../promotions.js";
import type * as rateLimit from "../rateLimit.js";
import type * as ratings from "../ratings.js";
import type * as releases from "../releases.js";
import type * as requests from "../requests.js";
import type * as secureDocs from "../secureDocs.js";
import type * as seed from "../seed.js";
import type * as settings from "../settings.js";
import type * as sinkSource from "../sinkSource.js";
import type * as sources from "../sources.js";
import type * as storage from "../storage.js";
import type * as storageAssembly from "../storageAssembly.js";
import type * as submissions from "../submissions.js";
import type * as supabasePrimary from "../supabasePrimary.js";
import type * as supabaseSink from "../supabaseSink.js";
import type * as telegramBot from "../telegramBot.js";
import type * as twoFactor from "../twoFactor.js";
import type * as usageMetrics from "../usageMetrics.js";
import type * as users from "../users.js";
import type * as verification from "../verification.js";
import type * as whatsapp from "../whatsapp.js";
import type * as whatsappBody from "../whatsappBody.js";
import type * as youtube from "../youtube.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  ads: typeof ads;
  ai: typeof ai;
  auth: typeof auth;
  automation: typeof automation;
  backup: typeof backup;
  backupData: typeof backupData;
  backupTables: typeof backupTables;
  campaigns: typeof campaigns;
  channelKeys: typeof channelKeys;
  channelPolicy: typeof channelPolicy;
  channelPush: typeof channelPush;
  channels: typeof channels;
  chat: typeof chat;
  contracts: typeof contracts;
  controlPanel: typeof controlPanel;
  crons: typeof crons;
  email: typeof email;
  employers: typeof employers;
  facebook: typeof facebook;
  facebookStore: typeof facebookStore;
  fileForward: typeof fileForward;
  fileQueueInternal: typeof fileQueueInternal;
  fileQueueMutations: typeof fileQueueMutations;
  finance: typeof finance;
  followups: typeof followups;
  http: typeof http;
  ingest: typeof ingest;
  ingestCatalog: typeof ingestCatalog;
  ingestParsers: typeof ingestParsers;
  internal: typeof internal_;
  jobApplications: typeof jobApplications;
  matching: typeof matching;
  notifications: typeof notifications;
  offers: typeof offers;
  openwa: typeof openwa;
  operations: typeof operations;
  payments: typeof payments;
  platformExpiry: typeof platformExpiry;
  promotions: typeof promotions;
  rateLimit: typeof rateLimit;
  ratings: typeof ratings;
  releases: typeof releases;
  requests: typeof requests;
  secureDocs: typeof secureDocs;
  seed: typeof seed;
  settings: typeof settings;
  sinkSource: typeof sinkSource;
  sources: typeof sources;
  storage: typeof storage;
  storageAssembly: typeof storageAssembly;
  submissions: typeof submissions;
  supabasePrimary: typeof supabasePrimary;
  supabaseSink: typeof supabaseSink;
  telegramBot: typeof telegramBot;
  twoFactor: typeof twoFactor;
  usageMetrics: typeof usageMetrics;
  users: typeof users;
  verification: typeof verification;
  whatsapp: typeof whatsapp;
  whatsappBody: typeof whatsappBody;
  youtube: typeof youtube;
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
