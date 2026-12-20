# Phase 1 inventory — admin web actions (v6.30.9)

Every `api.*` call in the admin web UI is listed below. Each action has one contract in
`config/admin-contracts.json`, one real handler, and no stub. `scripts/check-admin-contracts.mjs`
fails the build if any action is missing, unhandled, or reads a response key that the handler does
not return. `scripts/check-admin-api-coverage.mjs --strict` also fails the build if any action is
unhandled or any dead button uses a stub.

Result on 2026-12-20: **137 actions used, 137 handled, 0 missing, 0 dead buttons, 0 stub handlers.**

| Action | Screen(s) | Handler | Response shape | What screen reads |
|--------|-----------|---------|----------------|-------------------|
| `api.ads.createAd` | AdminAds.tsx | backendShim.ts (explicit handler) | object | — |
| `api.ads.deleteAd` | AdminAds.tsx | backendShim.ts (explicit handler) | object | — |
| `api.ads.listAll` | AdminAds.tsx | backendShim.ts (explicit handler) | array | — |
| `api.ads.updateAd` | AdminAds.tsx | backendShim.ts (explicit handler) | object | — |
| `api.campaigns.changeCampaignState` | EmailCampaigns.tsx | backendShim.ts (explicit handler) | object | — |
| `api.campaigns.getEmailStatus` | AdminSettings.tsx, EmailCampaigns.tsx | backendShim.ts (explicit handler) | { configured, keyPrefix, fromName, fromAddress, replyTo, subscribers, unsubscribed } | `configured`, `keyPrefix`, `fromName`, `fromAddress`, `replyTo`, `subscribers`, `unsubscribed` |
| `api.campaigns.listCampaigns` | EmailCampaigns.tsx | backendShim.ts (explicit handler) | array | — |
| `api.campaigns.listSubscribers` | EmailCampaigns.tsx | backendShim.ts (explicit handler) | array | — |
| `api.campaigns.removeCampaign` | EmailCampaigns.tsx | backendShim.ts (explicit handler) | object | — |
| `api.campaigns.removeSubscriber` | EmailCampaigns.tsx | backendShim.ts (explicit handler) | object | — |
| `api.campaigns.saveCampaign` | EmailCampaigns.tsx | backendShim.ts (explicit handler) | object | — |
| `api.campaigns.setSubscriberStatus` | EmailCampaigns.tsx | backendShim.ts (explicit handler) | object | — |
| `api.channelKeys.getBotProfile` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: getBotProfile) | object | — |
| `api.channelKeys.getGuardStatus` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: getGuardStatus) | object | — |
| `api.channelKeys.getStatus` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: getStatus) | object | — |
| `api.channelKeys.saveTelegram` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: saveTelegram) | object | — |
| `api.channelKeys.setBotProfile` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: setBotProfile) | object | — |
| `api.channelKeys.test` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: test) | object | — |
| `api.channelPush.getChannelHealth` | AdminControl.tsx, AdminSources.tsx | Edge: supabase/functions/telegram-admin (case: getChannelHealth) | { ok, title, channel_id, is_admin, bot_status, last_success, last_error } | `ok`, `title`, `channel_id`, `is_admin`, `bot_status`, `last_success`, `last_error` |
| `api.channelPush.getChannelSwitches` | AdminSettings.tsx | Edge: supabase/functions/telegram-admin (case: getChannelSwitches) | object | — |
| `api.channelPush.repush` | AdminAds.tsx, AdminControl.tsx, AdminOffers.tsx, AdminSubmissions.tsx | Edge: supabase/functions/telegram-admin (case: repush) | object | — |
| `api.channelPush.requestChannelCheck` | AdminControl.tsx | Edge: supabase/functions/telegram-admin (case: requestChannelCheck) | object | — |
| `api.channelPush.setChannelPaused` | AdminSettings.tsx | Edge: supabase/functions/telegram-admin (case: setChannelPaused) | object | — |
| `api.channels.getChannelSetup` | AdminSettings.tsx | Edge: supabase/functions/telegram-admin (case: getChannelSetup) | object | — |
| `api.channels.publishManual` | AdminPromotions.tsx, ChannelPublishCard.tsx | Edge: supabase/functions/telegram-admin (case: publishManual) | object | — |
| `api.contracts.archiveContract` | AdminContracts.tsx, AdminFinance.tsx | backendShim.ts (explicit handler) | object | — |
| `api.contracts.createContract` | ContractModal.tsx | backendShim.ts (explicit handler) | object | — |
| `api.contracts.createDraft` | ContractModal.tsx | backendShim.ts (explicit handler) | object | — |
| `api.contracts.getVoiceUrl` | ContractModal.tsx | adminModules.ts (Group A handler) | object | — |
| `api.contracts.list` | AdminContracts.tsx, AdminFinance.tsx, AdminIntelligence.tsx, AdminSubmissions.tsx | backendShim.ts (explicit handler) | array | — |
| `api.contracts.markPaid` | AdminContracts.tsx, ContractModal.tsx | backendShim.ts (explicit handler) | object | — |
| `api.contracts.updateDraft` | ContractModal.tsx | backendShim.ts (explicit handler) | object | — |
| `api.contracts.voidContract` | AdminContracts.tsx, ContractModal.tsx | backendShim.ts (explicit handler) | object | — |
| `api.controlPanel.buildIndexNow` | AdminControl.tsx, AdminIntelligence.tsx | adminModules.ts (Group A handler) | object | — |
| `api.controlPanel.getControlPanel` | AdminControl.tsx, AdminIntelligence.tsx | backendShim.ts (explicit handler) | { totals, rates, notices, automation, policy, timeline, byCategory } | `totals`, `rates`, `notices`, `automation`, `policy`, `timeline`, `byCategory`, `generatedAt` |
| `api.controlPanel.listArchive` | AdminIntelligence.tsx | adminModules.ts (Group A handler) | array | — |
| `api.controlPanel.listLiveNotices` | AdminControl.tsx | adminModules.ts (Group A handler) | array | — |
| `api.controlPanel.listReturningClients` | AdminIntelligence.tsx | adminModules.ts (Group A handler) | array | — |
| `api.controlPanel.publishLiveNotice` | AdminControl.tsx | adminModules.ts (Group A handler) | object | — |
| `api.controlPanel.runArchiveNow` | AdminControl.tsx, AdminIntelligence.tsx | adminModules.ts (Group A handler) | object | — |
| `api.controlPanel.searchIndex` | AdminIntelligence.tsx | adminModules.ts (Group A handler) | object | — |
| `api.employers.getRatingStats` | AdminIntelligence.tsx | adminModules.ts (Group A handler) | { total, average, filled, manual, buckets } | `total`, `average`, `filled`, `manual`, `buckets` |
| `api.employers.listRatings` | AdminIntelligence.tsx | adminModules.ts (Group A handler) | array | — |
| `api.employers.recalcNow` | AdminControl.tsx, AdminIntelligence.tsx | adminModules.ts (Group A handler) | object | — |
| `api.employers.setRating` | AdminIntelligence.tsx | adminModules.ts (Group A handler) | object | — |
| `api.finance.addEntry` | AdminFinance.tsx | adminModules.ts (Group A handler) | object | — |
| `api.finance.deleteEntry` | AdminFinance.tsx | adminModules.ts (Group A handler) | object | — |
| `api.finance.listEntries` | AdminFinance.tsx | adminModules.ts (Group A handler) | array | — |
| `api.followups.addManualFollowup` | AdminClients.tsx | backendShim.ts (explicit handler) | object | — |
| `api.followups.deleteFollowup` | AdminClients.tsx | backendShim.ts (explicit handler) | object | — |
| `api.followups.getFollowupStats` | AdminClients.tsx | backendShim.ts (explicit handler) | object | — |
| `api.followups.listFollowups` | AdminClients.tsx | backendShim.ts (explicit handler) | array | — |
| `api.followups.updateFollowup` | AdminClients.tsx | backendShim.ts (explicit handler) | object | — |
| `api.ingest.addBlocklist` | AdminSources.tsx | adminModules.ts (Group A handler) | object | — |
| `api.ingest.listPending` | AdminSources.tsx | adminModules.ts (Group A handler) | array | `title`, `id`, `category`, `source_url` |
| `api.ingest.removeBlocklist` | AdminSources.tsx | adminModules.ts (Group A handler) | object | — |
| `api.ingest.reviewPending` | AdminSources.tsx | adminModules.ts (Group A handler) | { ok, id, status, telegram } | `ok`, `telegram` |
| `api.ingest.status` | AdminSources.tsx | adminModules.ts (Group A handler) | { sources, logs, blocklist } | `sources`, `logs`, `blocklist` |
| `api.ingest.syncNow` | AdminPromotions.tsx, AdminSources.tsx | adminModules.ts (Group A handler) | { ok, sources, totals, results } | `ok`, `sources`, `totals`, `results` |
| `api.jobApplications.list` | AdminJobApplications.tsx | backendShim.ts (explicit handler) | array | — |
| `api.jobApplications.setStatus` | AdminJobApplications.tsx | backendShim.ts (explicit handler) | object | — |
| `api.jobApplications.stats` | AdminJobApplications.tsx | backendShim.ts (explicit handler) | object | — |
| `api.matching.getMatchStats` | AdminControl.tsx, AdminIntelligence.tsx | adminModules.ts (Group A handler) | { total, top, average, counts } | `top`, `average`, `counts`, `total` |
| `api.matching.listMatches` | AdminIntelligence.tsx | adminModules.ts (Group A handler) | { matches, total } | `matches`, `total` |
| `api.matching.listSuggestions` | AdminIntelligence.tsx | adminModules.ts (Group A handler) | array | `_id`, `requestPhone`, `offerTitle` |
| `api.matching.runMatchNow` | AdminControl.tsx, AdminIntelligence.tsx | adminModules.ts (Group A handler) | object | — |
| `api.matching.updateSuggestion` | AdminIntelligence.tsx | adminModules.ts (Group A handler) | object | — |
| `api.notifications.createNotification` | AdminNotifications.tsx | backendShim.ts (explicit handler) | object | — |
| `api.notifications.deleteNotification` | AdminNotifications.tsx | backendShim.ts (explicit handler) | object | — |
| `api.notifications.listAll` | AdminNotifications.tsx | backendShim.ts (explicit handler) | array | — |
| `api.offers.createOffer` | AdminOffers.tsx | backendShim.ts (explicit handler) | object | — |
| `api.offers.deleteOffer` | AdminOffers.tsx | backendShim.ts (explicit handler) | object | — |
| `api.offers.listAll` | AdminOffers.tsx | backendShim.ts (explicit handler) | array | — |
| `api.offers.updateOffer` | AdminOffers.tsx | backendShim.ts (explicit handler) | object | — |
| `api.operations.create` | AdminOperations.tsx | backendShim.ts (explicit handler) | object | — |
| `api.operations.list` | AdminOperations.tsx | backendShim.ts (explicit handler) | array | — |
| `api.operations.remove` | AdminOperations.tsx | backendShim.ts (explicit handler) | object | — |
| `api.operations.setArchived` | AdminOperations.tsx | backendShim.ts (explicit handler) | object | — |
| `api.operations.setStatus` | AdminOperations.tsx | backendShim.ts (explicit handler) | object | — |
| `api.operations.stats` | AdminOperations.tsx | backendShim.ts (explicit handler) | object | — |
| `api.operations.update` | AdminOperations.tsx | backendShim.ts (explicit handler) | object | — |
| `api.payments.deletePayment` | AdminPayments.tsx | adminModules.ts (Group A handler) | object | — |
| `api.payments.listPayments` | AdminPayments.tsx | adminModules.ts (Group A handler) | array | — |
| `api.payments.reviewPayment` | AdminPayments.tsx | adminModules.ts (Group A handler) | object | — |
| `api.payments.settlePayment` | AdminPayments.tsx | adminModules.ts (Group A handler) | object | — |
| `api.promotions.board` | AdminPromotions.tsx | adminModules.ts (Group A handler) | object | — |
| `api.promotions.markForwarded` | AdminPromotions.tsx | backendShim.ts (explicit handler) | object | — |
| `api.promotions.recordVerification` | AdminPromotions.tsx | backendShim.ts (explicit handler) | object | — |
| `api.promotions.replyToCustomer` | AdminPromotions.tsx | adminModules.ts (Group A handler) | object | — |
| `api.promotions.runVerificationSweep` | AdminPromotions.tsx | adminModules.ts (Group A handler) | object | — |
| `api.promotions.savePublisher` | AdminPromotions.tsx | backendShim.ts (explicit handler) | object | — |
| `api.releases.createRelease` | AdminReleases.tsx | adminModules.ts (Group A handler) | object | — |
| `api.releases.deleteRelease` | AdminReleases.tsx | adminModules.ts (Group A handler) | object | — |
| `api.releases.listAll` | AdminReleases.tsx | adminModules.ts (Group A handler) | array | — |
| `api.releases.updateRelease` | AdminReleases.tsx | adminModules.ts (Group A handler) | object | — |
| `api.requests.addNote` | AdminRequests.tsx | backendShim.ts (explicit handler) | object | — |
| `api.requests.list` | AdminRequests.tsx | backendShim.ts (explicit handler) | array | — |
| `api.requests.listContactMessages` | AdminPromotions.tsx | backendShim.ts (explicit handler) | array | — |
| `api.requests.remove` | AdminRequests.tsx | backendShim.ts (explicit handler) | object | — |
| `api.requests.setContactMessageStatus` | AdminPromotions.tsx | backendShim.ts (explicit handler) | object | — |
| `api.requests.setStatus` | AdminRequests.tsx | backendShim.ts (explicit handler) | object | — |
| `api.requests.stats` | AdminPage.tsx, AdminRequests.tsx | backendShim.ts (explicit handler) | object | — |
| `api.secureDocs.deleteDoc` | AdminSecureDocs.tsx | adminModules.ts (Group A handler) | object | — |
| `api.secureDocs.getDocValue` | AdminSecureDocs.tsx | adminModules.ts (Group A handler) | object | — |
| `api.secureDocs.getFileUrl` | AdminSecureDocs.tsx | adminModules.ts (Group A handler) | object | — |
| `api.secureDocs.listDocs` | AdminSecureDocs.tsx | adminModules.ts (Group A handler) | array | — |
| `api.secureDocs.uploadFile` | AdminSecureDocs.tsx | adminModules.ts (Group A handler) | object | — |
| `api.secureDocs.upsertDoc` | AdminSecureDocs.tsx | adminModules.ts (Group A handler) | object | — |
| `api.settings.ensureDefaults` | AdminSettings.tsx | backendShim.ts (explicit handler) | object | — |
| `api.settings.getAll` | AdminDeveloper.tsx, AdminSettings.tsx, FreePlanUsageCard.tsx | backendShim.ts (explicit handler) | array | — |
| `api.settings.updateSetting` | AdminDeveloper.tsx, AdminSettings.tsx, FreePlanUsageCard.tsx | backendShim.ts (explicit handler) | object | — |
| `api.sinkSource.mirrorStatus` | SupabaseMirrorCard.tsx | adminModules.ts (Group A handler) | object | — |
| `api.sources.create` | AdminSources.tsx | adminModules.ts (Group A handler) | object | — |
| `api.sources.remove` | AdminSources.tsx | adminModules.ts (Group A handler) | object | — |
| `api.sources.setAutomation` | AdminSources.tsx | adminModules.ts (Group A handler) | object | — |
| `api.sources.update` | AdminSources.tsx | adminModules.ts (Group A handler) | object | — |
| `api.storage.generateUploadUrl` | AdminSecureDocs.tsx, VoiceRecorder.tsx | adminModules.ts (Group A handler) | object | — |
| `api.storage.stats` | FreePlanUsageCard.tsx | adminModules.ts (Group A handler) | object | — |
| `api.submissions.deleteSubmission` | AdminSubmissions.tsx | backendShim.ts (explicit handler) | object | — |
| `api.submissions.getAdminStats` | AdminOverview.tsx | backendShim.ts (explicit handler) | object | — |
| `api.submissions.getOriginal` | AdminSubmissions.tsx | backendShim.ts (explicit handler) | object | — |
| `api.submissions.listAll` | AdminOverview.tsx, AdminSubmissions.tsx | backendShim.ts (explicit handler) | { id, title, status, category, _id } | `_id`, `status`, `title` |
| `api.submissions.logPublication` | PublishStudio.tsx | adminModules.ts (Group A handler) | object | — |
| `api.submissions.reviewAndUpdate` | AdminSubmissions.tsx | backendShim.ts (explicit handler) | { ok, id, status, telegram } | `ok`, `status` |
| `api.submissions.setStatus` | AdminSubmissions.tsx | backendShim.ts (explicit handler) | { ok, id, status, telegram } | `ok`, `status` |
| `api.submissions.togglePhoneVerified` | AdminSubmissions.tsx | backendShim.ts (explicit handler) | object | — |
| `api.telegramBot.pollNow` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: pollNow) | object | — |
| `api.telegramBot.registerWebhook` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: registerWebhook) | object | — |
| `api.telegramBot.setPolling` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: setPolling) | object | — |
| `api.telegramBot.syncCommands` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: syncCommands) | object | — |
| `api.telegramBot.unregisterWebhook` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: unregisterWebhook) | object | — |
| `api.telegramBot.webhookStatus` | ChannelKeysCard.tsx | Edge: supabase/functions/telegram-admin (case: webhookStatus) | object | — |
| `api.usageMetrics.collectNow` | FreePlanUsageCard.tsx | adminModules.ts (Group A handler) | object | — |
| `api.usageMetrics.purgeArchivedFiles` | FreePlanUsageCard.tsx | adminModules.ts (Group A handler) | object | — |
| `api.usageMetrics.summary` | FreePlanUsageCard.tsx | adminModules.ts (Group A handler) | object | — |
| `api.users.changePasswordAction` | AdminSettings.tsx | backendShim.ts (explicit handler) | object | — |
| `api.users.getSession` | AdminPage.tsx | backendShim.ts (explicit handler) | object | — |

## Admin app (React Native, `apps/admin-app`) actions → tables / Edge

The admin app uses the same tables and the same Edge functions (one contract, not a second
implementation). Its actions are:

| Action / call | Screen | Sent to | Reads |
|---------------|--------|---------|-------|
| `telegram-admin` `publishListing` | ListingsScreen, AutoIngestScreen | Edge `telegram-admin` | `ok`, `message_id`, `error` |
| `telegram-admin` `getChannelHealth` | ControlScreen, AutoIngestScreen, TelegramCard | Edge `telegram-admin` | `ok`, `title`, `channel_id`, `bot_status`, `is_admin`, `last_success`, `last_error` |
| `telegram-admin` `getChannelSetup/getChannelSwitches/setChannelPaused/publishManual/requestChannelCheck/syncCommands/webhookStatus/unregisterWebhook/setBotProfile` | SettingsScreen, PublishingScreen (TelegramCard) | Edge `telegram-admin` | `ok`, `configured`, `switches`, `error` |
| `telegram-admin` `channelPush.repush` | OffersScreen, AdsScreen | Edge `telegram-admin` | `ok`, `error` |
| `telegram-admin` `getBotProfile` / `publishManual` | PromotionsScreen | Edge `telegram-admin` | `ok`, `error` |
| `auto-ingest` `sync` | PromotionsScreen, AutoIngestScreen | Edge `auto-ingest` | `ok`, `sources`, `totals` |
| `listings` select/update/delete | ListingsScreen | Table `listings` (RLS admin) | rows, `error` |
| `ingest_sources` select/insert/update/delete | AutoIngestScreen | Table `ingest_sources` (RLS admin) | rows |
| `ingest_logs` select | AutoIngestScreen | Table `ingest_logs` (RLS admin read only) | rows |
| `ingest_blocklist` select/insert/delete | AutoIngestScreen | Table `ingest_blocklist` (RLS admin) | rows |
| `app_config` select | AutoIngestScreen, SettingsScreen, ControlScreen | Table `app_config` | `value` |
| `followups` select/insert/update/delete | ClientsScreen | Table `followups` | rows |
| `ads`, `offers`, `publishing_logs`, `profiles`, `contact_messages`, `employer_ratings`, `match_suggestions`, `promotion_verifications`, `promotion_publishers`, `promotion_replies` | respective screens | Tables (RLS admin) | rows |

## Removed dead buttons in v6.30.9
- Team access card (invite/role actions with no backend) — component deleted.
- Video publish card — component deleted.
- Resend email, notify buttons, start campaign, send test email, cleanup orphans, YouTube key save — removed.
- Facebook/WhatsApp connect card definitions — removed (not approved sources).

## Root causes documented before fixes
1. **Admin tasks dead on web, admin app, user app** — `api.ts` returned `"module:fn"`, but the shim dispatch split only on `.`; every Group A / Telegram module action returned `NOT_HANDLED`. Fixed by splitting on `[.:]` in the shim and in the `telegram-admin` Edge function.
2. **Live DB schema drift** — live tables were created by older versions with `CREATE TABLE IF NOT EXISTS`; later columns were never added (`listings.fields/contact_email/updated_at/admin_note/archived_at/expires_at/user_id/telegram_message_id`, `followups.name`, `job_applications.name/job_title`, `ads.image_url`, `notifications.target_*`, `finance.kind/title/currency/note`, `publishing_logs.action/channel/entity_*`, `releases.url/published_at`, `email_campaigns.target/scheduled_at`, `app_config.updated_by`, and the `orders` table). Queries and writes failed. Fixed by migration `20261221000000_v6309_ingest_pipeline.sql`.
3. **User listing never reached admin review** — `submissions.submit` used `.insert().select()`, but public users have no SELECT policy for their own pending row, so INSERT RETURNING failed under RLS. Fixed by generating the UUID client-side and inserting without `.select()`.
4. **Sections show zero/empty despite data** — old admin sources UI and control panel expected shapes (`rows`/`adapters`/`automation`) the shim did not return; 333 live active rows included garbage auto-ingest rows (`title='jobs'`, `source_url='/jobs/'`, `expires_at=null`) and duplicates; legacy `setStatus` rejected `rejected` and used a fixed 30-day expiry. Fixed by response shapes, cleanup of legacy rows in the migration, expiry 30/45/21 days, and real feed sources.
5. **Telegram `chat not found`** — the configured channel/bot was wrong or the bot was not an admin of the channel. `getChannelHealth` now calls real `getChat` and `getChatMember` and shows channel name, bot admin status, last success and last error; publish path skips already-published rows and saves `telegram_message_id`.
