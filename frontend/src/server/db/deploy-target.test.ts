import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { assertDatabase, missingForProduction, PRODUCTION_URL, resolveEnvironment } from "../../../scripts/deploy-target.mjs";
import { DATABASE, DEVELOPMENT_BRANCH, PRODUCTION_BRANCH, PROJECT } from "./production-target";

const server = (branch: string | null) => ({ project: PROJECT, database: DATABASE, branch });

describe("database of each environment", () => {
  it.each([
    ["production", PRODUCTION_BRANCH, true],
    ["production", DEVELOPMENT_BRANCH, false],
    ["preview", DEVELOPMENT_BRANCH, true],
    ["preview", PRODUCTION_BRANCH, false],
    ["development", DEVELOPMENT_BRANCH, true],
    ["development", PRODUCTION_BRANCH, false],
  ])("%s with %s: accepted = %s", (environment, branch, accepted) => {
    const run = () => assertDatabase(environment, server(branch));
    if (accepted) expect(run).not.toThrow();
    else expect(run).toThrow(`The ${environment} environment must use`);
  });

  it.each(["production", "preview", "development"])("%s refuses invalid identities", environment => {
    const right = environment === "production" ? PRODUCTION_BRANCH : DEVELOPMENT_BRANCH;
    for (const branch of [null, "", "production", "br-other", `${right} `, right.toUpperCase()]) {
      expect(() => assertDatabase(environment, server(branch))).toThrow("must use");
    }
    expect(() => assertDatabase(environment, undefined)).toThrow("must use");
    expect(() => assertDatabase(environment, { ...server(right), project: "other" })).toThrow("must use");
    expect(() => assertDatabase(environment, { ...server(right), database: "postgres" })).toThrow("must use");
  });

  it("fails closed when the environment is missing or unknown", () => {
    for (const value of [undefined, "", "staging", "Production", "constructor"]) {
      expect(() => resolveEnvironment(value)).toThrow("Unknown environment");
      expect(() => assertDatabase(value ?? "", server(DEVELOPMENT_BRANCH))).toThrow("Unknown environment");
    }
  });

  it("accepts a local build only when it is explicit, and never on Vercel", () => {
    expect(resolveEnvironment(undefined, ["--development"])).toBe("development");
    expect(resolveEnvironment("production")).toBe("production");
    expect(resolveEnvironment("preview")).toBe("preview");
    for (const value of ["production", "preview", "staging"]) {
      expect(() => resolveEnvironment(value, ["--development"])).toThrow("local builds");
    }
    expect(() => resolveEnvironment("production", ["--force"])).toThrow("only accepted option");
  });

  it("lists what production still lacks, without values", () => {
    const env = { BETTER_AUTH_SECRET: "hidden-a", RESEND_API_KEY: "hidden-b", AUTH_EMAIL_FROM: "hidden-c", CRON_SECRET: "hidden-d", BETTER_AUTH_URL: PRODUCTION_URL };
    const legal = { controller: "x", contactEmail: "y" };
    expect(missingForProduction(env, legal)).toEqual([]);
    expect(missingForProduction({ ...env, CRON_SECRET: " ", BETTER_AUTH_URL: "https://hidden.vercel.app" }, { ...legal, contactEmail: null }))
      .toEqual(["CRON_SECRET", `BETTER_AUTH_URL (${PRODUCTION_URL})`, "src/config/legal.json: contactEmail"]);
    expect(missingForProduction({}, legal)).toEqual(["BETTER_AUTH_SECRET", "CRON_SECRET", `BETTER_AUTH_URL (${PRODUCTION_URL})`]);
    // Without e-mail it is ready. With only half of the pair it is not.
    expect(missingForProduction({ ...env, RESEND_API_KEY: undefined, AUTH_EMAIL_FROM: undefined }, legal)).toEqual([]);
    expect(missingForProduction({ ...env, AUTH_EMAIL_FROM: "" }, legal)).toEqual(["AUTH_EMAIL_FROM"]);
  });

  it("stops the build with a failure code and without printing the connection", () => {
    const run = (env: Record<string, string>, ...args: string[]) => {
      const { status, stdout, stderr } = spawnSync(process.execPath, ["scripts/check-deploy-database.mjs", ...args],
        { env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: "test", ...env }, encoding: "utf8" });
      return { status, output: stdout + stderr };
    };
    const url = "postgresql://user:hidden-value@db.invalid/neondb";
    expect(run({ DATABASE_URL: url })).toMatchObject({ status: 1, output: expect.stringContaining("Unknown environment") });
    expect(run({ VERCEL_ENV: "production" })).toMatchObject({ status: 1, output: expect.stringContaining("not configured") });
    const unreachable = run({ VERCEL_ENV: "production", DATABASE_URL: url });
    expect(unreachable.status).toBe(1);
    expect(unreachable.output).toContain("Database check failed");
    expect(unreachable.output).not.toMatch(/hidden-value|db\.invalid|user:/);
  }, 30_000);
});
