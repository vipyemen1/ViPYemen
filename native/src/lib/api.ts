/**
 * Stable query keys for native screens.
 * Migrated from Convex to Supabase/public-cache (V6.28.0).
 */
export const api = {
  controlPanel: {
    publicState: "controlPanel:publicState",
  },
  submissions: {
    listPublished: "submissions:listPublished",
    getJobProfile: "submissions:getJobProfile",
    submit: "submissions:submit",
    requestPhoneOtp: "submissions:requestPhoneOtp",
    reactivate: "submissions:reactivate",
  },
  offers: {
    listPublished: "offers:listPublished",
  },
  ads: {
    listActive: "ads:listActive",
  },
  ratings: {
    summary: "ratings:summary",
    summaries: "ratings:summaries",
    submit: "ratings:submit",
  },
  storage: {
    generateUploadUrl: "storage:generateUploadUrl",
    registerUpload: "storage:registerUpload",
  },
  payments: {
    getQrUrls: "payments:getQrUrls",
    submitPayment: "payments:submitPayment",
    myPayments: "payments:myPayments",
  },
  chat: {
    getConversation: "chat:getConversation",
    sendMessage: "chat:sendMessage",
    markRead: "chat:markRead",
  },
  ai: {
    answer: "ai:answer",
  },
} as const;

export type ApiRef = string;
