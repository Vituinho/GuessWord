// Loaded into the test server with `node --import`, never by the application. Messages to the mail
// provider become files in a private folder, so the tests can open the links and nothing is sent.
import { randomUUID } from "node:crypto";
import { renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const folder = process.env.GW_MAIL_OUTBOX;
if (!folder) throw new Error("GW_MAIL_OUTBOX must name the folder for captured messages.");
const passThrough = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname !== "api.resend.com") return passThrough(input, init);
  const { to, text } = JSON.parse(init.body);
  const id = randomUUID();
  const file = join(folder, id);
  writeFileSync(file, JSON.stringify({ to, link: text.match(/https?:\S+/)[0] }), { mode: 0o600 });
  renameSync(file, `${file}.json`); // Readers only ever see complete files.
  return Response.json({ id });
};
