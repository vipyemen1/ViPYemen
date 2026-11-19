// k6 smoke/load test — لا يعتبر اختبار «ملايين» بل بداية قياس.
// التشغيل: BASE_URL=https://staging.example.com k6 run scripts/k6-smoke.js
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.BASE_URL || "https://vi-p-yemen.vercel.app";

export const options = {
  stages: [
    { duration: "30s", target: 100 },
    { duration: "1m", target: 100 },
    { duration: "30s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<800"],
  },
};

export default function () {
  const home = http.get(`${BASE}/`);
  check(home, { "home 200": (r) => r.status === 200 });
  const jobs = http.get(`${BASE}/jobs`);
  check(jobs, { "jobs 200": (r) => r.status === 200 });
  sleep(1);
}
