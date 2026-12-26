// Creates the Production variables of the Vercel project. Run it yourself, in a terminal:
//   node scripts/setup-production-env.mjs --dry-run
//   node scripts/setup-production-env.mjs
// With --email it also asks for the two optional Resend variables.
// It creates only what is missing. It never replaces or removes a variable, never prints a value
// and never starts a deployment. Values reach the Vercel CLI through its standard input.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { parseEnv } from "node:util";
import { neon } from "@neondatabase/serverless";
import { assertDatabase, PRODUCTION_URL } from "./deploy-target.mjs";

const dryRun = process.argv.includes("--dry-run");
if (process.argv.slice(2).some(option => !["--dry-run", "--email"].includes(option))) throw new Error("As opções são --dry-run e --email.");
const NAMES = ["DATABASE_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "CRON_SECRET",
  ...(process.argv.includes("--email") ? ["RESEND_API_KEY", "AUTH_EMAIL_FROM"] : [])];
const project = ["--project", "guessword", "--scope", "vituinhos-projects"];
// On Windows the npm shim can fail through cmd.exe, so run the global CLI's entry point with node.
const windowsCli = join(process.env.APPDATA ?? "", "npm", "node_modules", "vercel", "dist", "vc.js");
const [vercel, first] = process.platform === "win32" && existsSync(windowsCli) ? [process.execPath, [windowsCli]] : ["vercel", []];
const cli = (args, input) => spawnSync(vercel, [...first, ...args, ...project], { input, encoding: "utf8" });

/** Names only. The listing is asked without values. */
function existing() {
  const run = cli(["env", "ls", "production", "--json"]);
  try { return new Set(JSON.parse(run.stdout).envs.map(({ key }) => key)); }
  catch { throw new Error("Não foi possível listar as variáveis. Confira `vercel whoami`."); }
}

/** The pooled address of the production branch, confirmed by the server itself. */
async function databaseUrl() {
  const url = new URL(parseEnv(readFileSync(".env.neon-production.local", "utf8")).PRODUCTION_DATABASE_URL_UNPOOLED);
  const [endpoint, ...rest] = url.hostname.split(".");
  if (!endpoint.endsWith("-pooler")) url.hostname = [`${endpoint}-pooler`, ...rest].join(".");
  const [server] = await neon(url.href)`select current_database() as database,
    current_setting('neon.project_id', true) as project, current_setting('neon.branch_id', true) as branch`;
  assertDatabase("production", server);
  return url.href;
}

async function ask(question, valid, hidden = false) {
  if (!process.stdin.isTTY) return "";
  let muted = false;
  const output = new Writable({ write(chunk, encoding, done) { if (!muted) process.stdout.write(chunk, encoding); done(); } });
  const terminal = createInterface({ input: process.stdin, output, terminal: true });
  try {
    for (;;) {
      const reply = terminal.question(question);
      muted = hidden;
      const value = (await reply).trim();
      muted = false;
      if (hidden) process.stdout.write("\n");
      if (!value || valid(value)) return value;
      console.log("Formato não reconhecido. Tente de novo ou deixe em branco para pular.");
    }
  } finally { terminal.close(); }
}

const present = existing();
const missing = NAMES.filter(name => !present.has(name));
console.log(`Já existem em Production: ${NAMES.filter(name => present.has(name)).join(", ") || "nenhuma"}`);
console.log(`Faltam: ${missing.join(", ") || "nenhuma"}`);
const url = missing.includes("DATABASE_URL") ? await databaseUrl() : undefined;
if (url) console.log("Banco conferido: branch production, conexão com pool.");
if (dryRun) { console.log("Simulação: nada foi criado."); process.exit(0); }

const make = {
  DATABASE_URL: () => url,
  BETTER_AUTH_SECRET: () => randomBytes(48).toString("base64url"),
  BETTER_AUTH_URL: () => PRODUCTION_URL,
  CRON_SECRET: () => randomBytes(48).toString("base64url"),
  RESEND_API_KEY: () => ask("RESEND_API_KEY (não aparece ao digitar; Enter para pular): ", value => /^re_\w{16,}$/.test(value), true),
  AUTH_EMAIL_FROM: () => ask("AUTH_EMAIL_FROM, como GuessWord <conta@seu-dominio> (Enter para pular): ",
    value => /^[^<>\r\n]+<[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+>$/.test(value) && !/@resend\.dev>$/i.test(value)),
};
for (const name of missing) {
  const value = await make[name]();
  if (!value) { console.log(`pulada   ${name}`); continue; }
  const kind = ["BETTER_AUTH_URL", "AUTH_EMAIL_FROM"].includes(name) ? "--no-sensitive" : "--sensitive";
  const run = cli(["env", "add", name, "--environment", "production", kind], value);
  // The CLI output is not repeated: it could contain the value.
  if (run.status) throw new Error(`A Vercel recusou ${name} (código ${run.status}). As anteriores foram mantidas; execute de novo para continuar.`);
  console.log(`criada   ${name}`);
}
const now = existing();
const left = NAMES.filter(name => !now.has(name));
console.log(left.length ? `Ainda faltam: ${left.join(", ")}` : "Todas as variáveis necessárias existem. Nenhum deploy foi iniciado.");
