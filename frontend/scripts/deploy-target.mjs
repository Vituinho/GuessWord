// Which Neon branch each environment may use. The database itself is asked who it is, because the
// name of an environment or variable says nothing about where the connection really goes.
const PROJECT = "long-band-55477868";
const DATABASE = "neondb";
const DEVELOPMENT_BRANCH = "br-holy-shape-b6jokil2";
const BRANCHES = new Map([
  ["production", "br-twilight-scene-b60nxwsh"],
  ["preview", DEVELOPMENT_BRANCH],
  ["development", DEVELOPMENT_BRANCH],
]);

/** The only address of the official site. Production trusts no other origin. */
export const PRODUCTION_URL = "https://guessword-pi.vercel.app";

/** Safe to print: never carries connection details. */
export class DeployCheckError extends Error {}

/**
 * On Vercel, VERCEL_ENV decides. Outside it, a local build has to say `--development`.
 * @param {string | undefined} vercelEnv
 * @param {string[]} args
 * @returns {string}
 */
export function resolveEnvironment(vercelEnv, args = []) {
  const local = args.length === 1 && args[0] === "--development";
  if (args.length && !local) throw new DeployCheckError("The only accepted option is --development.");
  if (local && vercelEnv && vercelEnv !== "development") {
    throw new DeployCheckError("--development is only for local builds.");
  }
  const environment = local ? "development" : vercelEnv;
  if (!environment || !BRANCHES.has(environment)) {
    throw new DeployCheckError("Unknown environment: expected VERCEL_ENV production or preview, or --development for a local build.");
  }
  return environment;
}

/**
 * @param {string} environment
 * @param {{ project?: string | null, branch?: string | null, database?: string | null } | undefined} target What the server reports.
 */
export function assertDatabase(environment, target) {
  const expected = BRANCHES.get(environment);
  if (!expected) throw new DeployCheckError("Unknown environment.");
  if (target?.project !== PROJECT || target.database !== DATABASE || target.branch !== expected) {
    throw new DeployCheckError(`The ${environment} environment must use database ${DATABASE} on Neon branch ${expected}.`);
  }
}

/**
 * What the production build still lacks: accounts and password recovery that work, and legal pages
 * without blanks. Returns names only, never values.
 * @param {Record<string, string | undefined>} env
 * @param {Record<string, string | null>} legal
 */
export function missingForProduction(env, legal) {
  const has = name => Boolean(env[name]?.trim());
  const variables = ["BETTER_AUTH_SECRET", "CRON_SECRET"].filter(name => !has(name));
  // E-mail is optional, because accounts are recovered with codes. Half of the pair is a mistake.
  const mail = ["RESEND_API_KEY", "AUTH_EMAIL_FROM"];
  if (mail.some(has)) variables.push(...mail.filter(name => !has(name)));
  if (env.BETTER_AUTH_URL !== PRODUCTION_URL) variables.push(`BETTER_AUTH_URL (${PRODUCTION_URL})`);
  const fields = Object.keys(legal).filter(name => !legal[name]?.trim());
  return [...variables, ...fields.map(name => `src/config/legal.json: ${name}`)];
}
