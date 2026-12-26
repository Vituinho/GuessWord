// Smoke test of the account flows on a running deployment, using a synthetic account that it
// creates and deletes. Run from frontend/, where .env.local points at the development database:
//   node --env-file=.env.local scripts/smoke-account.mjs <deployment-url>
// Vercel Previews are reached through `vercel curl`, which passes deployment protection.
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";

const target = new URL(process.argv[2] ?? "http://localhost:3000");
const local = ["localhost", "127.0.0.1"].includes(target.hostname);
const preview = target.protocol === "https:" && /^guessword-[a-z0-9-]+-vituinhos-projects\.vercel\.app$/.test(target.hostname);
if (!local && !preview) throw new Error("Use um endereço local ou de Preview do GuessWord. Produção não é aceita.");

const work = `.smoke-${process.pid}`;
// On Windows the npm shim can fail through cmd.exe, so run the global CLI's entry point with node.
const windowsCli = join(process.env.APPDATA ?? "", "npm", "node_modules", "vercel", "dist", "vc.js");
const [vercel, vercelArgs] = process.platform === "win32" && existsSync(windowsCli)
  ? [process.execPath, [windowsCli]] : ["vercel", []];
let failures = 0;

function check(label, passed, detail = "") {
  console.info(`${passed ? "  ok    " : "  FALHOU"} ${label}${!passed && detail ? ` (${detail})` : ""}`);
  if (!passed) failures++;
  return passed;
}

function store(jar, lines) {
  for (const line of lines) {
    const [pair] = line.split(";");
    const at = pair.indexOf("=");
    const name = pair.slice(0, at).trim();
    const value = pair.slice(at + 1);
    if (!value || /max-age=0\b/i.test(line)) jar.delete(name);
    else jar.set(name, value);
  }
}

async function send(path, method, headers, body) {
  if (local) {
    const response = await fetch(new URL(path, target), { method, headers, body, redirect: "manual" });
    return { status: response.status, cookies: response.headers.getSetCookie(), text: await response.text() };
  }
  // Headers (cookies) and body (passwords) go through files, not through the process list.
  mkdirSync(work, { recursive: true });
  writeFileSync(`${work}/headers`, Object.entries(headers).map(([name, value]) => `${name}: ${value}`).join("\n"), { mode: 0o600 });
  writeFileSync(`${work}/data`, body ?? "", { mode: 0o600 });
  writeFileSync(`${work}/body`, "");
  writeFileSync(`${work}/head`, "");
  const run = spawnSync(vercel, [...vercelArgs, "curl", path, "--deployment", target.origin, "--scope", "vituinhos-projects",
    "--", "-s", "-X", method, "-H", `@${work}/headers`, ...(body ? ["--data-binary", `@${work}/data`] : []),
    "-o", `${work}/body`, "-D", `${work}/head`, "-w", "%{http_code}"], { encoding: "utf8" });
  const status = Number(run.stdout?.trim().match(/\d{3}$/)?.[0] ?? 0);
  if (!status) throw new Error("O vercel curl não respondeu. Confira `vercel whoami`.");
  const cookies = readFileSync(`${work}/head`, "utf8").split(/\r?\n/)
    .filter(line => /^set-cookie:/i.test(line)).map(line => line.slice(line.indexOf(":") + 1).trim());
  return { status, cookies, text: readFileSync(`${work}/body`, "utf8") };
}

/** One device, with its own cookies. */
function device() {
  const jar = new Map();
  return async (path, data, method = data ? "POST" : "GET") => {
    const headers = { Origin: target.origin };
    if (jar.size) headers.Cookie = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
    if (data) headers["Content-Type"] = "application/json";
    const response = await send(path, method, headers, data ? JSON.stringify(data) : undefined);
    store(jar, response.cookies);
    let json = null;
    try { json = JSON.parse(response.text); } catch { /* not every route answers with JSON */ }
    return { status: response.status, json };
  };
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("Defina DATABASE_URL com o banco de desenvolvimento.");
  const sql = neon(process.env.DATABASE_URL);
  const [db] = await sql`select current_database() as name, current_setting('neon.branch_id', true) as branch`;
  if (db.name !== "neondb" || db.branch !== "br-holy-shape-b6jokil2") throw new Error("O banco não é o de desenvolvimento.");

  const email = `gw-smoke-${randomUUID()}@example.com`;
  const first = `Smoke-1-${randomUUID()}`;
  const second = `Smoke-2-${randomUUID()}`;
  const third = `Smoke-3-${randomUUID()}`;
  const phone = device();
  const laptop = device();
  let userId;

  const owned = async () => (await sql`
    select
      (select count(*) from users where id=${userId})::int as users,
      (select count(*) from sessions where user_id=${userId})::int as sessions,
      (select count(*) from accounts where user_id=${userId})::int as accounts,
      (select count(*) from user_word_progress where user_id=${userId})::int as progress,
      (select count(*) from user_level_progress where user_id=${userId})::int as levels,
      (select count(*) from study_sessions where user_id=${userId})::int as studies,
      (select count(*) from study_attempts where user_id=${userId})::int as attempts,
      (select count(*) from vocabulary_lists where user_id=${userId})::int as lists,
      (select count(*) from recovery_codes where user_id=${userId})::int as codes,
      (select count(*) from verifications where value=${userId})::int as verifications
  `)[0];

  // Generated addresses of production deployments look the same as Previews, so ask Vercel which one it is.
  if (preview) {
    const run = spawnSync(vercel, [...vercelArgs, "api", `/v13/deployments/${target.hostname}`, "--scope", "vituinhos-projects", "-X", "GET", "--raw"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    let deployment;
    try { deployment = JSON.parse(run.stdout); } catch { /* handled below */ }
    if (!deployment?.id || deployment.target) throw new Error("Não foi possível confirmar que o endereço é de um Preview. Produção não é aceita.");
  }
  console.info(`Alvo: ${target.origin}`);
  try {
    check("servidor responde", (await phone("/api/health")).status === 200);
    if (process.argv.includes("--somente-publico")) {
      // No account and no password: only what an anonymous visitor can reach.
      check("exclusão sem senha é recusada", (await phone("/api/auth/delete-user", {})).json?.code === "CONFIRMATION_REQUIRED");
      check("rota privada exige login", (await phone("/api/vocabulary/progress")).status === 401);
      return;
    }

    const signup = await phone("/api/auth/sign-up/email", { email, password: first, name: "Conta de verificação" });
    userId = signup.json?.user?.id;
    if (!check("cadastro", signup.status === 200 && Boolean(userId), `status ${signup.status}`)) return;
    if (!check("o deploy usa o banco de desenvolvimento", (await owned()).users === 1)) {
      await phone("/api/auth/delete-user", { password: first, confirmation: "EXCLUIR" });
      userId = undefined;
      return;
    }
    check("sessão persiste entre requisições", (await phone("/api/auth/get-session")).json?.user?.id === userId
      && (await phone("/configuracoes")).status === 200);

    const login = await laptop("/api/auth/sign-in/email", { email, password: first });
    check("login em um segundo dispositivo", login.status === 200, `status ${login.status}`);

    const challenge = await phone("/api/study/challenges", { mode: "typed_without_hints" });
    const answered = await phone(`/api/study/challenges/${challenge.json?.challengeId}/submit`, { answer: "zzz" });
    const wordId = (await phone("/api/vocabulary")).json?.items?.[0]?.id;
    const favorite = await phone(`/api/vocabulary/favorites/${Number(wordId)}`, undefined, "PUT");
    const list = await phone("/api/vocabulary/lists", { name: "Lista de verificação", wordId });
    check("estudo, favorito e lista gravados",
      answered.status === 200 && favorite.status === 200 && list.status === 201,
      `${answered.status}/${favorite.status}/${list.status}`);
    // Word 600 with a known count, so that the exact effect of the import can be read back.
    const old = { 600: { attempts: 3, correctAttempts: 2, incorrectAttempts: 1, streakCorrect: 2 } };
    const imports = [];
    for (const apply of [false, true, true]) imports.push((await phone("/api/progress/import", { wordProgress: old, apply })).json?.imported);
    const [imported] = await sql`select attempts from user_word_progress where user_id=${userId} and word_id=600`;
    check("importação da primeira versão grava uma única vez", imports.join() === "1,1,0" && imported?.attempts >= 3, imports.join());
    const copy = await phone("/api/account/export");
    check("cópia dos dados da conta", copy.status === 200 && copy.json?.account?.email === email);
    check("páginas legais são públicas",
      (await Promise.all(["/termos", "/privacidade", "/excluir-conta", "/contato"].map(path => device()(path)))).every(page => page.status === 200));


    const changed = await phone("/api/auth/change-password", { currentPassword: first, newPassword: second });
    check("troca de senha", changed.status === 200, `status ${changed.status}`);
    check("este dispositivo continua conectado", (await phone("/api/auth/get-session")).json?.user?.id === userId);
    check("o outro dispositivo foi desconectado", !(await laptop("/api/auth/get-session")).json?.user);
    check("senha antiga recusada", (await device()("/api/auth/sign-in/email", { email, password: first })).status === 401);
    check("login com a nova senha", (await laptop("/api/auth/sign-in/email", { email, password: second })).status === 200);

    const codes = (await phone("/api/auth/recovery-codes/generate", { password: second })).json?.codes ?? [];
    check("dez códigos de recuperação criados", codes.length === 10 && (await owned()).codes === 10);
    const recover = (address, code) => device()("/api/auth/recovery-codes/recover", { email: address, code, newPassword: third });
    const [unknown, wrong] = [await recover(`nao-${email}`, codes[0]), await recover(email, "0000-0000-0000-0000")];
    check("mesma recusa para conta inexistente e código errado",
      unknown.status === 400 && wrong.status === 400 && JSON.stringify(unknown.json) === JSON.stringify(wrong.json));
    check("senha recuperada com um código", (await recover(email, codes[0])).status === 200);
    check("o código usado não funciona de novo", (await recover(email, codes[0])).status === 400 && (await owned()).codes === 9);
    check("recuperação encerra todas as sessões", !(await phone("/api/auth/get-session")).json?.user
      && !(await laptop("/api/auth/get-session")).json?.user);
    check("login com a senha recuperada", (await phone("/api/auth/sign-in/email", { email, password: third })).status === 200);

    const refused = await phone("/api/auth/delete-user", { password: first, confirmation: "EXCLUIR" });
    check("exclusão com senha errada recusada", refused.status === 400 && (await owned()).users === 1, `status ${refused.status}`);
    await sql`insert into verifications(id,identifier,value,expires_at)
      values(${randomUUID()}, ${`reset-password:${randomUUID()}`}, ${userId}, now()+interval '1 hour')`;
    const before = await owned();
    check("há dados de todos os tipos antes de excluir", Object.values(before).every(count => count > 0), JSON.stringify(before));
    const deleted = await phone("/api/auth/delete-user", { password: third, confirmation: "EXCLUIR" });
    check("exclusão de conta", deleted.status === 200, `status ${deleted.status}`);
    const after = await owned();
    check("nenhum dado da conta restou no banco", Object.values(after).every(count => count === 0), JSON.stringify(after));
    check("sessões encerradas", !(await phone("/api/auth/get-session")).json?.user
      && (await laptop("/api/vocabulary/progress")).status === 401);
    check("login da conta excluída recusado", (await device()("/api/auth/sign-in/email", { email, password: third })).status === 401);
  } finally {
    // Only ever the account created above, matched by id and e-mail.
    if (userId) {
      const [left] = await sql`select count(*)::int as users from users where id=${userId}`;
      if (left.users) {
        await sql`delete from verifications where value=${userId}`;
        await sql`delete from users where id=${userId} and email=${email}`;
        console.info("  conta de verificação removida pela limpeza do script");
      }
    }
    rmSync(work, { recursive: true, force: true });
  }
}

main()
  .catch(error => { failures++; console.error(error instanceof Error ? error.message : "A verificação falhou."); })
  .finally(() => {
    console.info(failures ? `${failures} verificação(ões) falharam.` : "Todas as verificações passaram.");
    process.exitCode = failures ? 1 : 0;
  });
