import { expect, it } from "vitest";
import { trustedOrigins } from "./origins";

const env = { BETTER_AUTH_URL: "https://app.example.com/x", VERCEL_URL: "one.vercel.app", VERCEL_BRANCH_URL: "branch.vercel.app" };

it("accepts deployment hosts only on Preview", () => {
  expect(trustedOrigins({ ...env, VERCEL_ENV: "preview" }))
    .toEqual(["https://app.example.com", "https://one.vercel.app", "https://branch.vercel.app"]);
  expect(trustedOrigins({ ...env, VERCEL_ENV: "production" })).toEqual(["https://app.example.com"]);
  expect(trustedOrigins({})).toEqual([]);
});
