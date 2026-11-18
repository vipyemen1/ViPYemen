import { makeFunctionReference } from "convex/server";

const q = <T = any>(name: string) =>
  makeFunctionReference<"query", any, T>(name);
const m = <T = any>(name: string) =>
  makeFunctionReference<"mutation", any, T>(name);
const a = <T = any>(name: string) =>
  makeFunctionReference<"action", any, T>(name);

/**
 * Stable references to the existing Convex functions. The native app shares
 * the exact same backend as the web app — no duplicate API and no WebView.
 */
export const api = {
  controlPanel: {
    publicState: q("controlPanel:publicState"),
  },
  submissions: {
    listPublished: q("submissions:listPublished"),
    getJobProfile: q("submissions:getJobProfile"),
    submit: m("submissions:submit"),
    requestPhoneOtp: a("submissions:requestPhoneOtp"),
    reactivate: m("submissions:reactivate"),
  },
  offers: {
    listPublished: q("offers:listPublished"),
  },
  ads: {
    listActive: q("ads:listActive"),
  },
  ratings: {
    summary: q("ratings:summary"),
    summaries: q("ratings:summaries"),
    submit: m("ratings:submit"),
  },
  storage: {
    generateUploadUrl: m("storage:generateUploadUrl"),
    registerUpload: m("storage:registerUpload"),
  },
  payments: {
    getQrUrls: q("payments:getQrUrls"),
    submitPayment: m("payments:submitPayment"),
    myPayments: q("payments:myPayments"),
  },
  chat: {
    getConversation: q("chat:getConversation"),
    sendMessage: m("chat:sendMessage"),
    markRead: m("chat:markRead"),
  },
  ai: {
    answer: a("ai:answer"),
  },
};
